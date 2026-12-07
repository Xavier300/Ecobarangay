import { useSyncExternalStore } from "react";
import { isRunningInExpoGo } from "expo";
import { Platform } from "react-native";
type PushState = "unknown" | "granted" | "denied" | "error";
let state: PushState = "unknown";
const listeners = new Set<() => void>();
export function setPushState(next: PushState) {
  state = next;
  listeners.forEach((listener) => listener());
}
export function usePushMessage() {
  const current = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    () => state,
    () => "unknown" as PushState,
  );
  if (Platform.OS === "web" || isRunningInExpoGo())
    return "Native push is unavailable in Expo Go/web. In-app Alerts remain available.";
  if (current === "denied")
    return "Push permission is denied. You can enable it in your phone settings; in-app Alerts still work.";
  if (current === "error") return "Push setup could not be completed. In-app Alerts still work.";
  if (current === "granted")
    return "Push permission is granted. This does not confirm delivery; in-app Alerts remain available.";
  return "Device push permission has not been checked yet. In-app Alerts remain available.";
}
