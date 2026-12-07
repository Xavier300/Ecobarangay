import type { MobileRole } from "../auth/roles";
import type { submitComplianceForm, submitResidentReport } from "../services/resident";
import type { ComplianceDecision } from "../services/collector";

export type OfflineProfile = {
  full_name: string | null;
  phone: string | null;
  zone: string | null;
  status: string | null;
  avatar_url: string | null;
};
export type OfflineAccount = {
  user: { id: string; email?: string };
  role: "resident" | "collector";
  profile: OfflineProfile;
  verifiedAt: number;
};
export type Operation =
  | { kind: "report"; input: Parameters<typeof submitResidentReport>[0] }
  | { kind: "compliance"; input: Parameters<typeof submitComplianceForm>[0] }
  | {
      kind: "review";
      formId: string;
      decision: ComplianceDecision;
      comment: string;
      label?: string;
    }
  | { kind: "collection"; scheduleId: string; label?: string };
export type PendingAction = {
  id: string;
  userId: string;
  role: OfflineAccount["role"];
  zone: string | null;
  createdAt: string;
  status: "pending" | "failed";
  error?: string;
  operation: Operation;
};
const prefix = "ecobarangay_offline_v1_";
export const offlineMaxAge = 7 * 24 * 60 * 60 * 1000;
let revision = 0;
const listeners = new Set<() => void>();
export function subscribeOffline(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
export function offlineRevision() {
  return revision;
}
export function notifyOffline() {
  revision++;
  for (const listener of listeners) listener();
}
function read<T>(key: string): T | null {
  const raw = localStorage.getItem(prefix + key);
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  localStorage.setItem(prefix + key, JSON.stringify(value));
}
export function accountScope(account: OfflineAccount) {
  return `${account.user.id}:${account.role}:${account.profile.zone || ""}`;
}
export function savedAccount(now = Date.now()): OfflineAccount | null {
  const value = read<OfflineAccount>("account");
  if (
    !value?.user?.id ||
    !["resident", "collector"].includes(value.role) ||
    !value.profile ||
    value.profile.status === "Disabled" ||
    !Number.isFinite(value.verifiedAt) ||
    now < value.verifiedAt ||
    now - value.verifiedAt > offlineMaxAge
  )
    return null;
  return value;
}
export function saveAccount(
  user: OfflineAccount["user"],
  role: MobileRole,
  profile: OfflineProfile,
) {
  if (role !== "resident" && role !== "collector") {
    forgetAccount();
    return;
  }
  const previous = read<OfflineAccount>("account");
  const next: OfflineAccount = { user, role, profile, verifiedAt: Date.now() };
  if (previous && accountScope(previous) !== accountScope(next)) clearCachedData(previous.user.id);
  write("account", next);
}
export function forgetAccount() {
  const previous = read<OfflineAccount>("account");
  if (previous?.user?.id) clearCachedData(previous.user.id);
  localStorage.removeItem(prefix + "account");
}
export function clearCachedData(userId: string) {
  const keys = Array.from({ length: localStorage.length }, (_, index) => localStorage.key(index));
  for (const key of keys)
    if (key?.startsWith(prefix + "data:" + userId + ":")) localStorage.removeItem(key);
}
export function cacheData<T>(account: OfflineAccount, data: T) {
  write("data:" + accountScope(account), { savedAt: Date.now(), data });
}
export function cachedData<T>(account: OfflineAccount): { savedAt: number; data: T } | null {
  return read("data:" + accountScope(account));
}
export function pendingActions(userId: string): PendingAction[] {
  const value = read<PendingAction[]>("queue:" + userId);
  return Array.isArray(value)
    ? value.filter(
        (item) =>
          item &&
          typeof item === "object" &&
          item.userId === userId &&
          typeof item.id === "string" &&
          item.operation &&
          ["report", "compliance", "review", "collection"].includes(item.operation.kind),
      )
    : [];
}
function saveQueue(userId: string, actions: PendingAction[]) {
  write("queue:" + userId, actions);
  notifyOffline();
}
export function addAction(action: PendingAction) {
  const actions = pendingActions(action.userId);
  // Keep one decision per record until it syncs or is explicitly discarded.
  const target = (op: Operation) =>
    op.kind === "review" ? op.formId : op.kind === "collection" ? op.scheduleId : null;
  if (
    actions.some(
      (item) =>
        target(action.operation) &&
        item.operation.kind === action.operation.kind &&
        target(item.operation) === target(action.operation),
    )
  )
    throw new Error("An update for this record is already saved. Sync or remove it first.");
  if (actions.length >= 100)
    throw new Error("You have 100 saved actions. Sync or remove some before saving more.");
  saveQueue(action.userId, [...actions, action]);
}
export function removeAction(userId: string, id: string) {
  saveQueue(
    userId,
    pendingActions(userId).filter((item) => item.id !== id),
  );
}
export function failAction(userId: string, id: string, error: string) {
  saveQueue(
    userId,
    pendingActions(userId).map((item) =>
      item.id === id ? { ...item, status: "failed", error } : item,
    ),
  );
}
export function retryActions(userId: string, ids?: string[]) {
  saveQueue(
    userId,
    pendingActions(userId).map((item) =>
      !ids || ids.includes(item.id) ? { ...item, status: "pending", error: undefined } : item,
    ),
  );
}
let running: Promise<void> | null = null;
const executing = new Set<string>();
export function actionIsSyncing(id: string) {
  return executing.has(id);
}
export function flushActions(
  account: OfflineAccount,
  execute: (action: PendingAction) => Promise<void>,
  allowed: () => boolean,
  connectionError: (error: unknown) => boolean,
  cleanup: (action: PendingAction) => void = () => {},
): Promise<void> {
  if (running) return running;
  running = (async () => {
    for (const action of pendingActions(account.user.id)) {
      if (!allowed()) break;
      if (!pendingActions(action.userId).some((item) => item.id === action.id)) continue;
      if (action.status === "failed") continue;
      if (action.role !== account.role || action.zone !== account.profile.zone) {
        failAction(
          action.userId,
          action.id,
          "Your role or barangay assignment changed. Remove this saved action and create a new one.",
        );
        continue;
      }
      try {
        executing.add(action.id);
        notifyOffline();
        await execute(action);
        removeAction(action.userId, action.id);
        cleanup(action);
      } catch (error) {
        // An uncertain network result stays pending and reuses the same operation ID.
        if (connectionError(error)) break;
        failAction(
          action.userId,
          action.id,
          error instanceof Error
            ? error.message
            : (error as { message?: string })?.message || "The server did not accept this action.",
        );
      } finally {
        executing.delete(action.id);
      }
    }
  })().finally(() => {
    running = null;
    notifyOffline();
  });
  return running;
}
