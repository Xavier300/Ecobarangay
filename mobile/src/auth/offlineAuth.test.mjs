import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "../../../node_modules/typescript/lib/typescript.js";
import * as store from "../offline/store.ts";
import { trustedRole } from "./roles.ts";

const script = ts.transpileModule(
  readFileSync(new URL("./AuthProvider.tsx", import.meta.url), "utf8"),
  {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.ReactJSX,
    },
  },
).outputText;
const profile = {
  full_name: "Resident",
  phone: "09123456789",
  zone: "Zone 1",
  status: "Active",
  avatar_url: null,
};
function harness({
  online = true,
  role = "resident",
  disabled = false,
  identityError = null,
  sessionError = null,
  cached = true,
} = {}) {
  const values = new Map();
  globalThis.localStorage = {
    getItem: (key) => values.get(key) ?? null,
    setItem: (key, value) => values.set(key, value),
    removeItem: (key) => values.delete(key),
    key: (index) => [...values.keys()][index] ?? null,
    get length() {
      return values.size;
    },
  };
  if (cached) store.saveAccount({ id: "person", email: "person@example.test" }, role, profile);
  const calls = [],
    alerts = [],
    hooks = [],
    effects = [];
  let cursor = 0,
    authListener,
    connectedListener,
    networkListener,
    foregroundListener,
    periodic,
    verified = null;
  const session = {
    user: { id: "person", email: "person@example.test" },
    access_token: "private-token",
    refresh_token: "private-refresh",
  };
  const react = {
    createContext: () => ({ Provider: "Provider" }),
    useState(initial) {
      const index = cursor++;
      if (!(index in hooks)) hooks[index] = initial;
      return [
        hooks[index],
        (value) => {
          hooks[index] = typeof value === "function" ? value(hooks[index]) : value;
        },
      ];
    },
    useRef(value) {
      const index = cursor++;
      return (hooks[index] ||= { current: value });
    },
    useCallback(callback) {
      cursor++;
      return callback;
    },
    useEffect(effect) {
      const index = cursor++;
      if (!(index in hooks)) {
        hooks[index] = true;
        effects.push(effect);
      }
    },
    useContext() {},
  };
  const connection = {
    async networkAvailable() {
      calls.push("network");
      return online;
    },
    isConnectionError: (error) => error?.message === "Network request failed",
    connectionFailed() {
      online = false;
      connectedListener?.(true);
    },
    subscribeConnection(callback) {
      connectedListener = callback;
      return () => {};
    },
  };
  const supabase = {
    auth: {
      async getSession() {
        calls.push("session");
        return { data: { session }, error: sessionError };
      },
      async getUser() {
        calls.push("identity");
        return { data: { user: session.user }, error: identityError };
      },
      onAuthStateChange(callback) {
        authListener = callback;
        return { data: { listener: null, subscription: { unsubscribe() {} } } };
      },
      startAutoRefresh() {},
      stopAutoRefresh() {},
      async signOut() {
        calls.push("signout");
        authListener("SIGNED_OUT");
        return { error: online ? null : new Error("Network request failed") };
      },
    },
    from(table) {
      calls.push(table);
      const result = {
        data:
          table === "user_roles"
            ? [{ role }]
            : { ...profile, status: disabled ? "Disabled" : "Active" },
        error: null,
      };
      const query = {
        select() {
          return query;
        },
        eq() {
          return query;
        },
        maybeSingle() {
          return Promise.resolve(result);
        },
        then(resolve, reject) {
          return Promise.resolve(result).then(resolve, reject);
        },
      };
      return query;
    },
  };
  const dependencies = {
    react,
    "react/jsx-runtime": { jsx: (type, props) => ({ type, props }) },
    "react-native": {
      Alert: { alert: (...args) => alerts.push(args) },
      AppState: {
        currentState: "active",
        addEventListener(_, callback) {
          foregroundListener = callback;
          return { remove() {} };
        },
      },
    },
    "expo-network": {
      addNetworkStateListener(callback) {
        networkListener = callback;
        return { remove() {} };
      },
    },
    "../supabase/client": { supabase },
    "../notifications/registration": { unregisterCurrentPushToken: async () => {} },
    "./roles": { trustedRole },
    "../offline/store": store,
    "../offline/connection": connection,
    "../offline/actions": {
      setVerifiedAccount: (account) => {
        verified = account;
      },
      async syncSavedActions(account) {
        calls.push("sync");
        assert.equal(verified.user.id, account.user.id);
        for (const action of store.pendingActions(account.user.id))
          store.removeAction(account.user.id, action.id);
      },
    },
  };
  const context = {
    exports: {},
    require: (name) => {
      assert.ok(dependencies[name], name);
      return dependencies[name];
    },
    Error,
    localStorage: globalThis.localStorage,
    setTimeout: (callback) => queueMicrotask(callback),
    setInterval: (callback) => {
      periodic = callback;
      return 1;
    },
    clearInterval() {},
  };
  runInNewContext(script, context);
  const render = () => {
    cursor = 0;
    return context.exports.AuthProvider({ children: null }).props.value;
  };
  render();
  for (const effect of effects) effect();
  return {
    render,
    calls,
    alerts,
    values,
    get verified() {
      return verified;
    },
    reconnect() {
      online = true;
      networkListener({ isConnected: true, isInternetReachable: true });
    },
    disconnect() {
      online = false;
      networkListener({ isConnected: false, isInternetReachable: false });
    },
    foreground() {
      foregroundListener("active");
    },
    periodic() {
      periodic();
    },
  };
}
async function settle() {
  for (let index = 0; index < 30; index++) await Promise.resolve();
}

test("offline cold startup restores only a previously verified mobile identity without a live session", async () => {
  const h = harness({ online: false });
  await settle();
  const auth = h.render();
  assert.equal(auth.user.id, "person");
  assert.equal(auth.role, "resident");
  assert.equal(auth.session, null);
  assert.equal(auth.offline, true);
  assert.equal(auth.loading, false);
  assert.equal(h.verified, null);
  assert.deepEqual(h.calls, ["network"]);
});
test("first-time offline startup cannot enter a mobile dashboard", async () => {
  const h = harness({ online: false, cached: false });
  await settle();
  const auth = h.render();
  assert.equal(auth.user, null);
  assert.equal(auth.role, null);
  assert.match(auth.error, /Connect to the internet/);
  assert.equal(auth.loading, false);
});
test("admin and official roles have no cached offline access", async () => {
  for (const role of ["admin", "official"]) {
    const h = harness({ online: false, role });
    await settle();
    assert.equal(h.render().user, null);
    assert.equal(h.render().role, null);
  }
});
test("failed token refresh or identity network verification can restore local mobile access", async () => {
  for (const key of ["sessionError", "identityError"]) {
    const h = harness({ [key]: new Error("Network request failed") });
    await settle();
    const auth = h.render();
    assert.equal(auth.role, "resident");
    assert.equal(auth.session, null);
    assert.equal(auth.offline, true);
    assert.equal(h.verified, null);
  }
});
test("disabled and expired accounts are never restored from an offline snapshot after server rejection", async () => {
  for (const options of [{ disabled: true }, { identityError: new Error("Session expired") }]) {
    const h = harness(options);
    await settle();
    const auth = h.render();
    assert.equal(auth.role, null);
    assert.equal(store.savedAccount(), null);
    assert.equal(h.verified, null);
    assert.ok(auth.error);
  }
});
test("reconnecting verifies identity, role and profile before syncing saved actions", async () => {
  const h = harness({ online: false });
  await settle();
  store.addAction({
    id: "pending",
    userId: "person",
    role: "resident",
    zone: "Zone 1",
    createdAt: new Date().toISOString(),
    status: "pending",
    operation: { kind: "report", input: { userId: "person" } },
  });
  h.reconnect();
  await settle();
  const auth = h.render();
  assert.equal(auth.offline, false);
  assert.equal(auth.role, "resident");
  assert.equal(auth.session.user.id, "person");
  assert.equal(auth.syncRevision, 1);
  assert.ok(h.calls.indexOf("sync") > h.calls.indexOf("identity"));
  assert.ok(h.calls.indexOf("sync") > h.calls.indexOf("profiles"));
  assert.ok(h.calls.indexOf("sync") > h.calls.indexOf("user_roles"));
  const cached = [...h.values.values()].join(" ");
  assert.equal(cached.includes("private-token"), false);
  assert.equal(cached.includes("private-refresh"), false);
});
test("signout preserves pending actions until they are synced or explicitly removed", async () => {
  const h = harness({ online: false });
  await settle();
  store.addAction({
    id: "pending",
    userId: "person",
    role: "resident",
    zone: "Zone 1",
    createdAt: new Date().toISOString(),
    status: "pending",
    operation: { kind: "collection", scheduleId: "route" },
  });
  await h.render().signOut();
  assert.equal(h.calls.includes("signout"), false);
  assert.equal(h.render().user.id, "person");
  assert.equal(store.pendingActions("person").length, 1);
  assert.equal(h.alerts.length, 1);
});
test("offline signout clears cached account and data without requiring server success", async () => {
  const h = harness({ online: false });
  await settle();
  const a = store.savedAccount();
  store.cacheData(a, ["private"]);
  await h.render().signOut();
  assert.equal(h.render().user, null);
  assert.equal(store.savedAccount(), null);
  assert.equal(store.cachedData(a), null);
});
test("a connection lost while the app is open immediately removes sync permission", async () => {
  const h = harness();
  await settle();
  assert.equal(h.render().offline, false);
  assert.ok(h.verified);
  h.disconnect();
  assert.equal(h.render().offline, true);
  assert.equal(h.render().session, null);
  assert.equal(h.verified, null);
});
