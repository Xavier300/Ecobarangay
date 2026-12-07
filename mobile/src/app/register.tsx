import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useCallback, useEffect, useState } from "react";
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
import {
  AuthBackButton,
  AuthFooterPill,
  AuthPanelBackdrop,
  AuthPrimaryButton,
} from "../components/AuthDesign";
import { ForestBackground } from "../components/ForestBackground";

import {
  defaultServiceAreas,
  normalizeServiceAreas,
  type ServiceArea,
} from "../shared/serviceAreas";
import { isValidPhoneNumber, MAX_PHONE_DIGITS, normalizePhoneNumber } from "../shared/phone";
import { supabase } from "../supabase/client";

export default function Register() {
  const { styles, authColors, isDark } = useThemedStyles(createStyles);

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [zone, setZone] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [areas, setAreas] = useState<ServiceArea[]>(defaultServiceAreas);
  const [loadingAreas, setLoadingAreas] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [areaError, setAreaError] = useState("");
  const [success, setSuccess] = useState("");
  const accepted = localStorage.getItem("ecobarangay_mobile_terms_v1") === "accepted";

  const loadAreas = useCallback(async () => {
    setLoadingAreas(true);
    setAreaError("");
    try {
      const result = await supabase
        .from("service_areas")
        .select("zone")
        .eq("active", true)
        .order("zone");
      if (result.error) {
        setAreas(defaultServiceAreas);
        setAreaError(
          "Could not load active zones. Default Zone 1–6 choices are shown. Tap Retry to check again.",
        );
      } else if (!result.data?.length) {
        setAreas([]);
        setAreaError("No active zones are configured. Contact the barangay administrator.");
      } else {
        setAreas(normalizeServiceAreas(result.data || []));
        setAreaError("");
      }
    } catch {
      setAreas(defaultServiceAreas);
      setAreaError(
        "Could not load active zones. Default Zone 1–6 choices are shown. Tap Retry to check again.",
      );
    } finally {
      setLoadingAreas(false);
    }
  }, []);
  useEffect(() => {
    if (accepted) void loadAreas();
  }, [accepted, loadAreas]);
  const zones = [...new Set(areas.map((item) => item.zone))];

  async function submit() {
    setError("");
    if (!accepted) {
      setError("Please review and accept the Terms of Use first.");
      return;
    }
    if (
      !name.trim() ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      !isValidPhoneNumber(phone) ||
      !zone ||
      password.length < 6
    ) {
      setError(
        "Complete all required fields. Phone must be exactly 11 digits and password at least 6 characters.",
      );
      return;
    }
    if (password !== confirm) {
      setError("Passwords do not match.");
      return;
    }
    setBusy(true);
    const result = await supabase.auth.signUp({
      email: email.trim(),
      password,
      options: { data: { full_name: name.trim(), phone, zone } },
    });
    setBusy(false);
    if (result.error) setError(result.error.message);
    else
      setSuccess(
        result.data.session
          ? "Account created. Opening your resident dashboard..."
          : "Account created. Check your email to confirm it, then sign in.",
      );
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
            <View style={styles.panel}>
              <AuthPanelBackdrop />
              <AuthBackButton onPress={() => router.back()} />
              <Text style={styles.title}>Create account 🌱</Text>
              <Text style={styles.subtitle}>
                Join EcoBarangay to stay updated on waste collection schedules, learn how to
                segregate household waste, and report illegal dumping in public areas.
              </Text>
              {!accepted ? (
                <View style={styles.notice}>
                  <Text style={styles.noticeText}>
                    Please review the community rules before creating your account.
                  </Text>
                  <Pressable onPress={() => router.replace("/terms")}>
                    <Text style={styles.link}>Review terms →</Text>
                  </Pressable>
                </View>
              ) : (
                <>
                  <Field
                    label="FULL NAME"
                    value={name}
                    onChangeText={setName}
                    placeholder="Juan Dela Cruz"
                    autoComplete="name"
                  />
                  <Field
                    label="EMAIL ADDRESS"
                    value={email}
                    onChangeText={setEmail}
                    placeholder="juan@calatagan.com"
                    autoCapitalize="none"
                    keyboardType="email-address"
                    autoComplete="email"
                  />
                  <Field
                    label="PHONE NUMBER"
                    value={phone}
                    onChangeText={(value) => setPhone(normalizePhoneNumber(value))}
                    maxLength={MAX_PHONE_DIGITS}
                    placeholder="09170000000"
                    keyboardType="phone-pad"
                    autoComplete="tel"
                  />
                  <Text style={styles.label}>ZONE</Text>
                  <View style={styles.choices}>
                    {zones.map((item) => (
                      <Pressable
                        key={item}
                        onPress={() => setZone(item)}
                        style={[styles.choice, zone === item && styles.choiceSelected]}
                      >
                        <Text
                          style={[styles.choiceText, zone === item && styles.choiceTextSelected]}
                        >
                          {item}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                  {loadingAreas && <Text style={styles.zoneNote}>Checking active zones...</Text>}
                  {!!areaError && (
                    <Text accessibilityRole="alert" style={styles.zoneNote}>
                      {areaError}
                    </Text>
                  )}
                  {!loadingAreas && (!!areaError || !zones.length) && (
                    <Pressable onPress={loadAreas} style={styles.retry} accessibilityRole="button">
                      <Text style={styles.link}>Retry loading zones</Text>
                    </Pressable>
                  )}
                  <Text style={styles.label}>PASSWORD</Text>
                  <View style={styles.passwordRow}>
                    <TextInput
                      secureTextEntry={!showPassword}
                      value={password}
                      onChangeText={setPassword}
                      placeholder="At least 6 characters"
                      placeholderTextColor={authColors.placeholder}
                      style={styles.passwordInput}
                      autoComplete="new-password"
                    />
                    <Pressable onPress={() => setShowPassword(!showPassword)}>
                      <Text style={styles.link}>{showPassword ? "Hide" : "Show"}</Text>
                    </Pressable>
                  </View>
                  <Field
                    label="CONFIRM PASSWORD"
                    value={confirm}
                    onChangeText={setConfirm}
                    placeholder="Re-enter password"
                    secureTextEntry={!showPassword}
                    autoComplete="new-password"
                  />
                  {!!error && (
                    <Text accessibilityRole="alert" style={styles.error}>
                      {error}
                    </Text>
                  )}
                  {!!success && (
                    <Text accessibilityRole="alert" style={styles.success}>
                      {success}
                    </Text>
                  )}
                  {!success && (
                    <AuthPrimaryButton
                      disabled={busy || !zones.length}
                      onPress={submit}
                      label={busy ? "Creating account..." : "Create Account"}
                    />
                  )}
                  <Pressable onPress={() => router.replace("/login")}>
                    <AuthFooterPill>
                      <Text style={styles.foot}>
                        Already have an account? <Text style={styles.link}>Sign In</Text>
                      </Text>
                    </AuthFooterPill>
                  </Pressable>
                </>
              )}
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </ForestBackground>
  );
}

function Field(props: {
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  placeholder: string;
  autoCapitalize?: "none";
  keyboardType?: "email-address" | "phone-pad";
  autoComplete?: "name" | "email" | "tel" | "new-password";
  secureTextEntry?: boolean;
  maxLength?: number;
}) {
  const { styles, authColors } = useThemedStyles(createStyles);

  const { label, ...inputProps } = props;
  return (
    <View>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        {...inputProps}
        placeholderTextColor={authColors.placeholder}
        style={styles.input}
      />
    </View>
  );
}

function createStyles(theme: AppTheme) {
  const { colors, authColors, shadows, literal } = theme;
  return StyleSheet.create({
    page: { flex: 1 },
    content: {
      padding: 14,
      paddingBottom: 36,
      maxWidth: 520,
      width: "100%",
      alignSelf: "center",
    },
    panel: {
      overflow: "hidden",
      padding: 22,
      borderRadius: 24,
      borderWidth: 1,
      borderColor: authColors.panelBorder,
      backgroundColor: "transparent",
      ...shadows.authGlass,
    },
    title: {
      color: literal("#fff", "text"),
      fontSize: 30,
      fontWeight: "900",
      letterSpacing: -0.7,
      marginTop: 25,
    },
    subtitle: { color: authColors.subtitle, fontSize: 14, lineHeight: 22, marginTop: 7 },
    label: {
      marginTop: 21,
      marginBottom: 8,
      color: authColors.label,
      fontSize: 11,
      fontWeight: "900",
      letterSpacing: 1,
    },
    input: {
      height: 53,
      backgroundColor: authColors.control,
      borderWidth: 1,
      borderColor: authColors.controlBorder,
      borderRadius: 13,
      paddingHorizontal: 16,
      color: literal("#fff", "text"),
      fontSize: 15,
    },
    choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    choice: {
      borderRadius: 20,
      borderWidth: 1,
      borderColor: authColors.controlBorder,
      backgroundColor: authColors.control,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    choiceSelected: {
      backgroundColor: literal("rgba(185,237,123,0.22)", "surface"),
      borderColor: literal("#b9ed7b", "border"),
    },
    choiceText: { color: authColors.subtitle, fontWeight: "700" },
    choiceTextSelected: { color: literal("#f5ffe9", "text"), fontWeight: "900" },
    passwordRow: {
      flexDirection: "row",
      height: 53,
      alignItems: "center",
      backgroundColor: authColors.control,
      borderWidth: 1,
      borderColor: authColors.controlBorder,
      borderRadius: 13,
      paddingHorizontal: 16,
    },
    passwordInput: { flex: 1, fontSize: 15, color: literal("#fff", "text") },
    link: { color: colors.limeSoft, fontWeight: "800" },
    error: {
      color: colors.danger,
      backgroundColor: colors.dangerSurface,
      borderWidth: 1,
      borderColor: literal("rgba(255,180,184,0.28)", "border"),
      borderRadius: 11,
      padding: 12,
      marginTop: 15,
      fontWeight: "700",
      lineHeight: 19,
    },
    success: {
      color: colors.limeSoft,
      backgroundColor: literal("rgba(63,166,104,0.18)", "surface"),
      borderWidth: 1,
      borderColor: literal("rgba(185,237,123,0.3)", "border"),
      borderRadius: 11,
      padding: 12,
      marginTop: 15,
      fontWeight: "700",
      lineHeight: 19,
    },
    foot: { color: literal("rgba(255,255,255,0.78)", "text"), textAlign: "center", fontSize: 13 },
    notice: {
      padding: 18,
      borderRadius: 16,
      borderWidth: 1,
      borderColor: authColors.controlBorder,
      backgroundColor: authColors.control,
      marginTop: 22,
      gap: 12,
    },
    noticeText: { color: authColors.subtitle, lineHeight: 21 },
    retry: { alignSelf: "flex-start", paddingVertical: 10 },
    zoneNote: { color: authColors.subtitle, fontSize: 12, marginTop: 8, lineHeight: 18 },
  });
}
