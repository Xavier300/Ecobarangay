import { isRunningInExpoGo } from "expo";
import { lazy, Suspense } from "react";
import { Platform } from "react-native";

// Importing expo-notifications itself throws in Android Expo Go. Keep that
// module behind a lazy boundary so the root navigator can still load there.
const NativePushNotifications = lazy(() =>
  import("./NativePushNotifications").then((module) => ({ default: module.PushNotifications })),
);

export function PushNotifications(props: { userId: string; enabled: boolean }) {
  if (Platform.OS === "web" || isRunningInExpoGo()) return null;

  return (
    <Suspense fallback={null}>
      <NativePushNotifications {...props} />
    </Suspense>
  );
}
