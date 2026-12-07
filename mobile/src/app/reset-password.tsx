import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import * as Linking from "expo-linking";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useState } from "react";
import {
  ActivityIndicator,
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
import {
  establishPasswordRecoverySession,
  updateRecoveredPassword,
} from "../auth/passwordRecovery";
import { AuthBrand, AuthPanelBackdrop, AuthPrimaryButton } from "../components/AuthDesign";
import { ForestBackground } from "../components/ForestBackground";

export default function ResetPassword() {
  const { styles, colors, authColors, isDark } = useThemedStyles(createStyles);

  const url = Linking.useLinkingURL();
  const [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [visible, setVisible] = useState(false);
  const [ready, setReady] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    async function prepare() {
      setError("");
      try {
        const recovered = await establishPasswordRecoverySession(url);
        if (active) {
          setReady(recovered);
          if (!recovered) {
            setError("This reset link is invalid or expired. Request a new link.");
          }
        }
      } catch (cause) {
        if (active) {
          setError(
            cause instanceof Error
              ? cause.message
              : "This reset link is invalid or expired. Request a new link.",
          );
        }
      }
    }
    void prepare();
    return () => {
      active = false;
    };
  }, [url]);

  async function submit() {
    if (password.length < 6) {
      setError("Use at least 6 characters.");
      return;
    }
    if (password !== confirmation) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      await updateRecoveredPassword(password);
      router.replace({ pathname: "/login", params: { passwordUpdated: "1" } });
    } catch (cause) {
      setError(
        cause instanceof Error ? cause.message : "Could not update your password. Try again.",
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
              <AuthBrand compact />
              <Text style={styles.title}>Choose a new password</Text>
              <Text style={styles.subtitle}>
                Create a new password for your EcoBarangay account.
              </Text>

              {!ready && !error ? (
                <View style={styles.loading}>
                  <ActivityIndicator color={colors.lime} />
                  <Text style={styles.loadingText}>Verifying your reset link...</Text>
                </View>
              ) : (
                <>
                  {ready && (
                    <>
                      <Text style={styles.label}>NEW PASSWORD</Text>
                      <View style={styles.passwordRow}>
                        <TextInput
                          autoCapitalize="none"
                          autoComplete="new-password"
                          secureTextEntry={!visible}
                          value={password}
                          onChangeText={setPassword}
                          placeholder="At least 6 characters"
                          placeholderTextColor={authColors.placeholder}
                          style={styles.passwordInput}
                        />
                        <Pressable onPress={() => setVisible(!visible)} accessibilityRole="button">
                          <Text style={styles.show}>{visible ? "Hide" : "Show"}</Text>
                        </Pressable>
                      </View>
                      <Text style={styles.label}>CONFIRM NEW PASSWORD</Text>
                      <TextInput
                        autoCapitalize="none"
                        autoComplete="new-password"
                        secureTextEntry={!visible}
                        value={confirmation}
                        onChangeText={setConfirmation}
                        onSubmitEditing={() => {
                          if (!busy && password && confirmation) void submit();
                        }}
                        placeholder="Re-enter your new password"
                        placeholderTextColor={authColors.placeholder}
                        style={styles.input}
                      />
                    </>
                  )}

                  {!!error && (
                    <Text accessibilityRole="alert" style={styles.error}>
                      {error}
                    </Text>
                  )}

                  {ready ? (
                    <AuthPrimaryButton
                      disabled={busy || !password || !confirmation}
                      onPress={submit}
                      label={busy ? "Saving..." : "Save new password"}
                    />
                  ) : (
                    <Pressable
                      onPress={() => router.replace("/forgot-password")}
                      style={styles.requestLink}
                    >
                      <Text style={styles.requestText}>Request a new reset link</Text>
                    </Pressable>
                  )}
                </>
              )}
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
      marginTop: 24,
      fontSize: 29,
      fontWeight: "900",
      letterSpacing: -0.7,
      color: literal("#fff", "text"),
    },
    subtitle: { marginTop: 8, color: authColors.subtitle, fontSize: 14, lineHeight: 21 },
    loading: { alignItems: "center", gap: 12, paddingVertical: 34 },
    loadingText: { color: literal("rgba(255,255,255,0.76)", "text"), fontWeight: "700" },
    label: {
      marginTop: 22,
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
    passwordRow: {
      flexDirection: "row",
      alignItems: "center",
      marginTop: 9,
      height: 53,
      borderWidth: 1,
      borderColor: authColors.controlBorder,
      borderRadius: 13,
      backgroundColor: authColors.control,
      paddingHorizontal: 16,
    },
    passwordInput: { flex: 1, fontSize: 15, color: literal("#fff", "text") },
    show: { fontSize: 13, color: literal("#e6facf", "text"), fontWeight: "900", paddingLeft: 10 },
    error: {
      marginTop: 15,
      padding: 12,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: literal("rgba(255,180,184,0.28)", "border"),
      color: colors.danger,
      backgroundColor: colors.dangerSurface,
      fontWeight: "700",
      lineHeight: 19,
    },
    requestLink: { alignSelf: "center", padding: 12, marginTop: 12 },
    requestText: { color: colors.limeSoft, fontWeight: "900", fontSize: 13 },
  });
}
