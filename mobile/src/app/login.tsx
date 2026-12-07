import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { router, useLocalSearchParams } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef, useState } from "react";
import {
  Animated,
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
import { useAuth } from "../auth/AuthProvider";
import { signInWithGoogle } from "../auth/google";
import {
  AuthBackButton,
  AuthBrand,
  AuthFooterPill,
  AuthPanelBackdrop,
  AuthPrimaryButton,
} from "../components/AuthDesign";
import { ForestBackground } from "../components/ForestBackground";

export default function Login() {
  const { styles, authColors, isDark } = useThemedStyles(createStyles);

  const params = useLocalSearchParams<{ passwordUpdated?: string }>();
  const { signIn } = useAuth();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const entrance = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(entrance, { toValue: 1, duration: 500, useNativeDriver: true }).start();
  }, [entrance]);
  async function submit() {
    setBusy(true);
    setError("");
    try {
      await signIn(email.trim(), password);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Sign in failed. Please try again.");
    } finally {
      setBusy(false);
    }
  }
  async function submitGoogle() {
    setBusy(true);
    setError("");
    try {
      await signInWithGoogle();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "Google sign-in failed. Please try again.");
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
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            <Animated.View
              style={[
                styles.panel,
                {
                  opacity: entrance,
                  transform: [
                    {
                      translateY: entrance.interpolate({
                        inputRange: [0, 1],
                        outputRange: [10, 0],
                      }),
                    },
                  ],
                },
              ]}
            >
              <AuthPanelBackdrop />
              <AuthBackButton onPress={() => router.back()} />
              <AuthBrand />
              <Text style={styles.title}>Welcome back</Text>
              <Text style={styles.subtitle}>Sign in to your EcoBarangay account.</Text>
              <Text style={styles.label}>EMAIL ADDRESS</Text>
              <TextInput
                autoCapitalize="none"
                autoComplete="email"
                keyboardType="email-address"
                value={email}
                onChangeText={setEmail}
                placeholder="name@example.com"
                placeholderTextColor={authColors.placeholder}
                style={styles.input}
              />
              <Text style={styles.label}>PASSWORD</Text>
              <View style={styles.passwordRow}>
                <TextInput
                  autoCapitalize="none"
                  autoComplete="password"
                  secureTextEntry={!visible}
                  value={password}
                  onChangeText={setPassword}
                  placeholder="Enter your password"
                  placeholderTextColor={authColors.placeholder}
                  style={styles.passwordInput}
                />
                <Pressable onPress={() => setVisible(!visible)} accessibilityRole="button">
                  <Text style={styles.show}>{visible ? "Hide" : "Show"}</Text>
                </Pressable>
              </View>
              <Pressable
                onPress={() =>
                  router.push({ pathname: "/forgot-password", params: { email: email.trim() } })
                }
                style={styles.forgotLink}
                accessibilityRole="button"
              >
                <Text style={styles.forgotText}>Forgot password?</Text>
              </Pressable>
              {params.passwordUpdated === "1" && (
                <Text accessibilityRole="alert" style={styles.success}>
                  Password updated. Sign in with your new password.
                </Text>
              )}
              {!!error && (
                <Text accessibilityRole="alert" style={styles.error}>
                  {error}
                </Text>
              )}
              <AuthPrimaryButton
                disabled={busy || !email.trim() || !password}
                onPress={submit}
                label={busy ? "Signing in..." : "Sign In"}
              />
              <View style={styles.divider}>
                <View style={styles.dividerLine} />
                <Text style={styles.dividerText}>or</Text>
                <View style={styles.dividerLine} />
              </View>
              <Pressable
                disabled={busy}
                onPress={submitGoogle}
                style={({ pressed }) => [
                  styles.googleButton,
                  busy && styles.disabled,
                  pressed && styles.pressed,
                ]}
                accessibilityRole="button"
              >
                <View style={styles.googleMark}>
                  <Text style={styles.googleIcon}>G</Text>
                </View>
                <Text style={styles.googleText}>
                  {busy ? "Please wait..." : "Continue with Google"}
                </Text>
              </Pressable>
              <Pressable onPress={() => router.push("/register")}>
                <AuthFooterPill>
                  <Text style={styles.registerText}>
                    Resident without an account? <Text style={styles.link}>Register</Text>
                  </Text>
                </AuthFooterPill>
              </Pressable>
              <View style={styles.links}>
                {[
                  ["Terms of Use", "terms"],
                  ["Privacy Policy", "privacy"],
                  ["CCTV & Data Notice", "cctv"],
                ].map(([label, notice]) => (
                  <Pressable
                    key={notice}
                    onPress={() => router.push({ pathname: "/legal/[notice]", params: { notice } })}
                  >
                    <Text style={styles.legalLink}>{label}</Text>
                  </Pressable>
                ))}
              </View>
            </Animated.View>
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
      fontSize: 30,
      fontWeight: "900",
      letterSpacing: -0.7,
      color: literal("#fff", "text"),
    },
    subtitle: { marginTop: 7, color: authColors.subtitle, fontSize: 14, lineHeight: 21 },
    label: {
      marginTop: 20,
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
    forgotLink: { alignSelf: "flex-end", paddingVertical: 10, paddingLeft: 12 },
    forgotText: { color: colors.limeSoft, fontWeight: "900", fontSize: 12.5 },
    success: {
      padding: 12,
      borderRadius: 11,
      borderWidth: 1,
      borderColor: literal("rgba(185,237,123,0.3)", "border"),
      color: colors.limeSoft,
      backgroundColor: literal("rgba(63,166,104,0.18)", "surface"),
      fontWeight: "700",
      lineHeight: 19,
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
    disabled: { opacity: 0.58 },
    pressed: { transform: [{ scale: 0.985 }], opacity: 0.94 },
    divider: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      marginTop: 20,
      marginBottom: 16,
    },
    dividerLine: {
      flex: 1,
      height: 1,
      backgroundColor: literal("rgba(255,255,255,0.2)", "surface"),
    },
    dividerText: { color: literal("rgba(255,255,255,0.67)", "text"), fontSize: 12 },
    googleButton: {
      height: 53,
      borderWidth: 1,
      borderColor: literal("rgba(255,255,255,0.75)", "border"),
      backgroundColor: literal("rgba(255,255,255,0.94)", "surface"),
      borderRadius: 13,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
    },
    googleMark: {
      width: 24,
      height: 24,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: literal("#fff", "surface"),
    },
    googleIcon: { fontSize: 18, fontWeight: "900", color: literal("#4285f4", "text") },
    googleText: { color: literal("#203629", "text"), fontWeight: "900", fontSize: 15 },
    registerText: { color: literal("rgba(255,255,255,0.78)", "text"), fontSize: 12.5 },
    link: { color: colors.limeSoft, fontWeight: "900" },
    links: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      gap: 15,
      marginTop: 22,
    },
    legalLink: {
      color: literal("rgba(230,250,207,0.85)", "text"),
      fontSize: 11.5,
      fontWeight: "800",
      textDecorationLine: "underline",
    },
  });
}
