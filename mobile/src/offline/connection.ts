import * as Network from "expo-network";

let disconnected = false;
const listeners = new Set<(offline: boolean) => void>();
export function subscribeConnection(listener: (offline: boolean) => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
function changeConnection(value: boolean) {
  if (disconnected === value) return;
  disconnected = value;
  for (const listener of listeners) listener(value);
}
export function isOffline() {
  return disconnected;
}
export function connectionFailed() {
  changeConnection(true);
}
export function connectionRestored() {
  changeConnection(false);
}
export async function networkAvailable() {
  const state = await Network.getNetworkStateAsync();
  disconnected = state.isConnected === false || state.isInternetReachable === false;
  return !disconnected;
}
export function isConnectionError(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const value = error as { name?: string; message?: string; status?: number };
  return (
    value.status === 0 ||
    value.name === "AuthRetryableFetchError" ||
    /network request failed|failed to fetch|networkerror|offline|timed? out|aborterror/i.test(
      value.message || "",
    ) ||
    value.name === "AbortError"
  );
}

// Bound disconnected requests, including token refresh, instead of leaving startup spinning.
export async function mobileFetch(input: RequestInfo | URL, init?: RequestInit) {
  const controller = new AbortController();
  const abort = () => controller.abort();
  const original = init?.signal;
  if (original?.aborted) controller.abort();
  original?.addEventListener("abort", abort);
  const timer = setTimeout(abort, 15000);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (error) {
    if (isConnectionError(error)) connectionFailed();
    throw error;
  } finally {
    clearTimeout(timer);
    original?.removeEventListener("abort", abort);
  }
}
