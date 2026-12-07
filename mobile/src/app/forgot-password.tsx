import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { requestPasswordReset } from "../auth/passwordRecovery";
import {
  AuthBackButton,
  AuthBrand,
  AuthPanelBackdrop,
  AuthPrimaryButton,
} from "../components/AuthDesign";
import { ForestBackground } from "../components/ForestBackground";

export default function ForgotPassword() {
  const { styles, authColors, isDark } = useThemedStyles(createStyles);

  const params = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(typeof params.email === "string" ? params.email : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [sent, setSent] = useState(false);

  async function submit() {
    setBusy(true);
    setError("");
    try {
      await requestPasswordReset(email.trim());
      setSent(true);
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not send the reset link. Try again.",
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <ForestBackground variant="auth">
      <StatusBar style={isDark ? "light" : "dark"} />
      <SafeAreaView style={styles.page}>
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          style={styles.page}
        >
          <ScrollView
            contentContainerStyle={styles.content}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.panel}>
              <AuthPanelBackdrop />
              <AuthBackButton onPress={() => router.back()} label="Back to sign in" />
              <AuthBrand compact />
              <Text style={styles.title}>Reset your password</Text>
              <Text style={styles.subtitle}>
                Enter your account email and we’ll send you a secure link to choose a new password.
              </Text>

              <Text style={styles.label}>EMAIL ADDRESS</Text>
              <TextInput
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                value={email}
                onChangeText={(value) => {
                  setEmail(value);
                  setSent(false);
                }}
                onSubmitEditing={() => {
                  if (!busy && email.trim()) void submit();
                }}
                placeholder="name@example.com"
                placeholderTextColor={authColors.placeholder}
                style={styles.input}
              />

              {!!error && (
                <Text accessibilityRole="alert" style={styles.error}>
                  {error}
                </Text>
              )}
              {sent && (
                <Text accessibilityRole="alert" style={styles.success}>
                  If an account uses this email, a reset link has been sent. Check your inbox and
                  spam folder.
                </Text>
              )}

              <AuthPrimaryButton
                disabled={busy || !email.trim()}
                onPress={submit}
                label={busy ? "Sending..." : "Send reset link"}
              />

              <Pressable onPress={() => router.replace("/login")} style={styles.signInLink}>
                <Text style={styles.signInText}>Back to Sign In</Text>
              </Pressable>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ForestBackground>
  );
}

function createStyles(theme: AppTheme) {
  const { colors, authColors, shadows, literal } = theme;
  return StyleSheet.create({
    page: { flex: 1 },
    content: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 14, paddingVertical: 18 },
    panel: {
      width: "100%",
      maxWidth: 430,
      alignSelf: "center",
      overflow: "hidden",
      padding: 22,
      borderRadius: 26,
      borderWidth: 1,
      borderColor: authColors.panelBorder,
      backgroundColor: "transparent",
      ...shadows.authGlass,
    },
    title: {
      marginTop: 22,
      fontSize: 29,
      fontWeight: "900",
      letterSpacing: -0.7,
      color: literal("#fff", "text"),
    },
    subtitle: { marginTop: 8, color: authColors.subtitle, fontSize: 14, lineHeight: 21 },
    label: {
      marginTop: 24,
      color: authColors.label,
      fontSize: 11,
      fontWeight: "900",
      letterSpacing: 1,
    },
    input: {
      marginTop: 9,
      height: 53,
      borderWidth: 1,
      borderColor: authColors.controlBorder,
      borderRadius: 13,
      backgroundColor: authColors.control,
      paddingHorizontal: 16,
      fontSize: 15,
      color: literal("#fff", "text"),
    },
    error: {
      marginTop: 13,
      padding: 12,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: literal("rgba(255,180,184,0.28)", "border"),
      color: colors.danger,
      backgroundColor: colors.dangerSurface,
      fontWeight: "700",
      lineHeight: 19,
    },
    success: {
      marginTop: 13,
      padding: 12,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: literal("rgba(185,237,123,0.3)", "border"),
      color: colors.limeSoft,
      backgroundColor: literal("rgba(63,166,104,0.18)", "surface"),
      fontWeight: "700",
      lineHeight: 19,
    },
    signInLink: { alignSelf: "center", padding: 12, marginTop: 12 },
    signInText: { color: colors.limeSoft, fontWeight: "900", fontSize: 13 },
  });
}
