import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { useEffect, useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../auth/AuthProvider";
import {
  canonicalServiceZone,
  defaultServiceAreas,
  normalizeServiceAreas,
  type ServiceArea,
} from "../shared/serviceAreas";
import { isValidPhoneNumber, MAX_PHONE_DIGITS, normalizePhoneNumber } from "../shared/phone";
import { supabase } from "../supabase/client";
import { ResidentBackdrop } from "./ResidentGlass";

import { OfflineStatus } from "./OfflineStatus";

export function CompleteResidentProfile() {
  const { styles } = useThemedStyles(createStyles);

  const { session, profile, offline, refreshRole, signOut } = useAuth();
  const [name, setName] = useState(profile?.full_name || "");
  const [phone, setPhone] = useState(normalizePhoneNumber(profile?.phone || ""));
  const [zone, setZone] = useState(canonicalServiceZone(profile?.zone || ""));
  const [areas, setAreas] = useState<ServiceArea[]>(defaultServiceAreas);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (offline) {
      setLoading(false);
      return;
    }
    void supabase
      .from("service_areas")
      .select("zone")
      .eq("active", true)
      .order("zone")
      .then(({ data, error: cause }) => {
        if (cause) {
          setAreas(defaultServiceAreas);
          setError("Could not check the latest zones. Showing the default Zone 1–6 choices.");
        } else if (!data?.length) {
          setAreas([]);
          setError("No active zones are configured. Contact the barangay administrator.");
        } else {
          setAreas(normalizeServiceAreas(data));
          setError("");
        }
        setLoading(false);
      });
  }, [offline]);

  async function save() {
    if (offline) {
      setError("Connect to the internet to complete your profile.");
      return;
    }
    if (!session || !name.trim() || !isValidPhoneNumber(phone) || !zone) {
      setError("Enter your name, an 11-digit phone number, and zone.");
      return;
    }
    setSaving(true);
    setError("");
    const result = await supabase
      .from("profiles")
      .update({ full_name: name.trim(), phone, zone, purok: null })
      .eq("id", session.user.id);
    if (result.error) setError(result.error.message);
    else await refreshRole();
    setSaving(false);
  }

  const zones = [...new Set(areas.map((area) => area.zone))];
  return (
    <ResidentBackdrop>
      <SafeAreaView style={styles.page}>
        <OfflineStatus />
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.panel}>
            <Text style={styles.title}>Complete your resident profile</Text>
            <Text style={styles.subtitle}>
              Google sign-in can create an account without the details needed for collection
              schedules. Please finish these fields before continuing.
            </Text>
            <Text style={styles.label}>FULL NAME</Text>
            <TextInput
              value={name}
              onChangeText={setName}
              style={styles.input}
              autoComplete="name"
            />
            <Text style={styles.label}>PHONE NUMBER</Text>
            <TextInput
              value={phone}
              onChangeText={(value) => setPhone(normalizePhoneNumber(value))}
              maxLength={MAX_PHONE_DIGITS}
              style={styles.input}
              keyboardType="phone-pad"
              autoComplete="tel"
            />
            <Text style={styles.label}>ZONE</Text>
            <View style={styles.choices}>
              {zones.map((item) => (
                <Pressable
                  key={item}
                  onPress={() => setZone(item)}
                  style={[styles.choice, zone === item && styles.selected]}
                >
                  <Text style={[styles.choiceText, zone === item && styles.selectedText]}>
                    {item}
                  </Text>
                </Pressable>
              ))}
            </View>
            {loading && <Text style={styles.zoneNote}>Checking active zones...</Text>}
            {!!error && (
              <Text accessibilityRole="alert" style={styles.error}>
                {error}
              </Text>
            )}
            <Pressable
              disabled={saving || !zones.length}
              onPress={save}
              style={[styles.button, (saving || !zones.length) && styles.disabled]}
            >
              <Text style={styles.buttonText}>{saving ? "Saving..." : "Save and Continue"}</Text>
            </Pressable>
            <Pressable onPress={signOut}>
              <Text style={styles.signOut}>Sign out</Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </ResidentBackdrop>
  );
}

function createStyles(theme: AppTheme) {
  const { colors, literal } = theme;
  return StyleSheet.create({
    page: { flex: 1 },
    content: { padding: 14, paddingBottom: 36 },
    panel: {
      padding: 22,
      width: "100%",
      maxWidth: 430,
      alignSelf: "center",
    },
    title: { color: literal("#fff", "text"), fontSize: 28, fontWeight: "900", marginTop: 8 },
    subtitle: { color: colors.muted, fontSize: 14, lineHeight: 21, marginTop: 8 },
    label: {
      marginTop: 22,
      marginBottom: 8,
      color: literal("rgba(255,255,255,0.9)", "text"),
      fontSize: 12,
      fontWeight: "800",
    },
    input: {
      height: 52,
      backgroundColor: colors.surfaceSoft,
      borderWidth: 1,
      borderColor: colors.borderStrong,
      borderRadius: 12,
      paddingHorizontal: 16,
      color: literal("#fff", "text"),
      fontSize: 15,
    },
    choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    choice: {
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSoft,
      borderRadius: 20,
      paddingHorizontal: 14,
      paddingVertical: 10,
    },
    selected: {
      backgroundColor: literal("rgba(158,232,47,0.2)", "surface"),
      borderColor: colors.lime,
    },
    choiceText: { color: colors.muted, fontWeight: "700" },
    selectedText: { color: literal("#fff", "text") },
    error: {
      backgroundColor: colors.dangerSurface,
      color: colors.danger,
      borderRadius: 10,
      padding: 12,
      marginTop: 18,
    },
    button: {
      height: 56,
      borderRadius: 14,
      backgroundColor: colors.lime,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 24,
    },
    disabled: { opacity: 0.55 },
    buttonText: { color: literal("#14301a", "text"), fontWeight: "900", fontSize: 16 },
    signOut: { color: colors.limeSoft, textAlign: "center", fontWeight: "800", marginTop: 20 },
    zoneNote: { color: colors.muted, fontSize: 12, marginTop: 8 },
  });
}
