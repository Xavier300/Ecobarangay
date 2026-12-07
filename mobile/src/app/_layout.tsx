import { useAppTheme } from "../appearance/useTheme";
import { Stack } from "expo-router";
import { ActivityIndicator, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AuthProvider, useAuth } from "../auth/AuthProvider";

import { ForestBackground } from "../components/ForestBackground";
import { ThemeProvider } from "../appearance/ThemeProvider";
import { PushNotifications } from "../notifications/push";

export default function RootLayout() {
  return (
    <ThemeProvider>
      <SafeAreaProvider>
        <AuthProvider>
          <AppNavigator />
        </AuthProvider>
      </SafeAreaProvider>
    </ThemeProvider>
  );
}

function AppNavigator() {
  const {
    theme: { appBackground, colors },
  } = useAppTheme();

  const { loading, role, session, user, offline } = useAuth();
  if (loading)
    return (
      <ForestBackground>
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <ActivityIndicator color={colors.lime} size="large" />
        </View>
      </ForestBackground>
    );
  return (
    <>
      <PushNotifications
        userId={user?.id || ""}
        enabled={!offline && (role === "resident" || role === "collector")}
      />
      <Stack
        screenOptions={{ headerShown: false, contentStyle: { backgroundColor: appBackground } }}
      >
        <Stack.Screen name="index" />
        <Stack.Protected guard={!user}>
          <Stack.Screen name="login" />
          <Stack.Screen name="forgot-password" />
          <Stack.Screen name="terms" />
          <Stack.Screen name="register" />
        </Stack.Protected>
        <Stack.Screen name="reset-password" />
        <Stack.Screen name="legal/[notice]" />
        <Stack.Protected guard={!!user && role === "resident"}>
          <Stack.Screen name="resident" />
        </Stack.Protected>
        <Stack.Protected guard={!!user && role === "collector"}>
          <Stack.Screen name="collector" />
        </Stack.Protected>
        <Stack.Protected guard={!!session && !offline && (role === "admin" || role === "official")}>
          <Stack.Screen name="web-portal" />
        </Stack.Protected>
      </Stack>
    </>
  );
}
