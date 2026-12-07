import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { useEffect } from "react";
import { AppState, Platform } from "react-native";
import { supabase } from "../supabase/client";
import { requestNotificationsScreen } from "./navigation";
import { saveRegisteredPushToken } from "./registration";
import { setPushState } from "./pushState";

const CHANNEL_ID = "ecobarangay-updates";

if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

function projectId() {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

async function saveToken(userId: string, token: string) {
  const result = await supabase.rpc("register_push_token", {
    p_expo_push_token: token,
    p_platform: Platform.OS,
    p_device_name: Device.deviceName || null,
    p_app_version: Constants.expoConfig?.version || null,
  });
  if (result.error) throw result.error;
  await saveRegisteredPushToken(token);
}

async function obtainToken() {
  if (Platform.OS === "web") return null;
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "EcoBarangay updates",
      importance: Notifications.AndroidImportance.HIGH,
      vibrationPattern: [0, 250, 250, 250],
      lightColor: "#9EE82F",
    });
  }
  let permission = await Notifications.getPermissionsAsync();
  if (!permission.granted) permission = await Notifications.requestPermissionsAsync();
  setPushState(permission.granted ? "granted" : "denied");
  if (!permission.granted) return null;
  const id = projectId();
  if (!id) throw new Error("The EAS project ID is missing from the Expo configuration.");
  return (await Notifications.getExpoPushTokenAsync({ projectId: id })).data;
}

export function PushNotifications({ userId, enabled }: { userId: string; enabled: boolean }) {
  useEffect(() => {
    if (!enabled || !userId || Platform.OS === "web") return;
    let disposed = false;
    const register = () =>
      void obtainToken()
        .then(async (token) => {
          if (!token || disposed) return;
          await saveToken(userId, token);
        })
        .catch((error) => {
          setPushState("error");
          console.warn("Push notification registration failed", error);
        });
    register();
    const appState = AppState.addEventListener("change", (state) => {
      if (state === "active") register();
    });

    return () => {
      disposed = true;
      appState.remove();
    };
  }, [enabled, userId]);

  useEffect(() => {
    if (Platform.OS === "web") return;
    let disposed = false;
    const open = (response: Notifications.NotificationResponse) =>
      requestNotificationsScreen(response.notification.request.content.data);
    const responseSubscription = Notifications.addNotificationResponseReceivedListener(open);
    void Notifications.getLastNotificationResponseAsync()
      .then((response) => {
        if (!response || disposed) return;
        open(response);
        void Notifications.clearLastNotificationResponseAsync().catch(() => setPushState("error"));
      })
      .catch(() => setPushState("error"));
    return () => {
      disposed = true;
      responseSubscription.remove();
    };
  }, []);

  return null;
}
