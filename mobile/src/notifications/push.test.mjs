import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "../../../node_modules/typescript/lib/typescript.js";

const script = ts.transpileModule(readFileSync(new URL("./push.tsx", import.meta.url), "utf8"), {
  compilerOptions: {
    module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022,
    jsx: ts.JsxEmit.ReactJSX,
  },
}).outputText;

function harness(platform, expoGo) {
  const exports = {};
  let imported = 0;
  let loader;
  const jsx = (type, props) => ({ type, props });
  const native = () => null;
  runInNewContext(script, {
    exports,
    require(name) {
      if (name === "expo") return { isRunningInExpoGo: () => expoGo };
      if (name === "react-native") return { Platform: { OS: platform } };
      if (name === "react/jsx-runtime") return { jsx };
      if (name === "react")
        return {
          Suspense: "Suspense",
          lazy: (load) => {
            loader = load;
            return "LazyPush";
          },
        };
      if (name === "./NativePushNotifications") {
        imported++;
        if (expoGo || platform === "web") throw new Error("Unsupported native notification import");
        return { PushNotifications: native };
      }
      throw new Error(`Unexpected import ${name}`);
    },
  });
  return {
    component: exports.PushNotifications,
    load: () => loader(),
    imports: () => imported,
    native,
  };
}

for (const platform of ["android", "ios"]) {
  test(`${platform} Expo Go never evaluates native push imports, before or after sign-in`, () => {
    const app = harness(platform, true);
    assert.equal(app.imports(), 0);
    assert.equal(app.component({ userId: "", enabled: false }), null);
    assert.equal(app.component({ userId: "resident", enabled: true }), null);
    assert.equal(app.imports(), 0);
  });
  test(`${platform} installed/development builds retain lazy native push and original props`, async () => {
    const app = harness(platform, false);
    const props = { userId: "resident", enabled: true };
    const tree = app.component(props);
    assert.equal(app.imports(), 0);
    assert.equal(tree.type, "Suspense");
    assert.equal(tree.props.children.type, "LazyPush");
    assert.deepEqual({ ...tree.props.children.props }, props);
    const loaded = await app.load();
    assert.equal(loaded.default, app.native);
    assert.equal(app.imports(), 1);
  });
}

test("Web skips native push imports", () => {
  const app = harness("web", false);
  assert.equal(app.component({ userId: "resident", enabled: true }), null);
  assert.equal(app.imports(), 0);
});
