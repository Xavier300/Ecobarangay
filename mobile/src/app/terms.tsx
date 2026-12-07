import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { router } from "expo-router";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { ForestBackground } from "../components/ForestBackground";

const rules = [
  [
    "Community & Reporting Rules",
    "Report suspected illegal dumping only in appropriate public areas, such as streets, waterways, public open lots, and communal areas. Do not report activity inside homes or private spaces.",
  ],
  [
    "Photos, Videos & Location",
    "Do not submit unnecessary personal information or photos of people unrelated to an incident. Authorized barangay personnel may review uploaded evidence and location information to handle and validate reports.",
  ],
  [
    "CCTV Monitoring",
    "EcoBarangay may use CCTV information from designated public monitoring areas for authorized waste-management and illegal-dumping monitoring. Your acknowledgment does not authorize or control CCTV operation.",
  ],
  [
    "Responsible Use & Privacy",
    "Provide accurate account information. Do not submit false, misleading, offensive, or intentionally inaccurate reports. Misuse may lead to account restrictions.",
  ],
] as const;

export default function Terms() {
  const { styles } = useThemedStyles(createStyles);

  const [agreed, setAgreed] = useState(false);
  return (
    <ForestBackground>
      <SafeAreaView style={styles.page}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.panel}>
            <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.back}>
              <Text style={styles.backText}>←</Text>
            </Pressable>
            <Text style={styles.title}>Before You Continue</Text>
            <Text style={styles.subtitle}>
              Please review the Terms of Use and Privacy Policy for EcoBarangay.
            </Text>
            <Text style={styles.body}>
              EcoBarangay is intended for waste collection monitoring and illegal-dumping reporting
              within <Text style={styles.strong}>Barangay Calatagan Proper</Text>.
            </Text>
            {rules.map(([heading, body]) => (
              <View key={heading} style={styles.section}>
                <Text style={styles.heading}>{heading}</Text>
                <Text style={styles.body}>{body}</Text>
              </View>
            ))}
            <View style={styles.links}>
              <Pressable
                onPress={() =>
                  router.push({ pathname: "/legal/[notice]", params: { notice: "terms" } })
                }
              >
                <Text style={styles.link}>Terms of Use</Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  router.push({ pathname: "/legal/[notice]", params: { notice: "privacy" } })
                }
              >
                <Text style={styles.link}>Privacy Policy</Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  router.push({ pathname: "/legal/[notice]", params: { notice: "cctv" } })
                }
              >
                <Text style={styles.link}>CCTV & Data Notice</Text>
              </Pressable>
            </View>
            <Pressable
              style={styles.agreement}
              onPress={() => setAgreed(!agreed)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: agreed }}
            >
              <View style={[styles.checkbox, agreed && styles.checked]}>
                <Text style={styles.check}>{agreed ? "✓" : ""}</Text>
              </View>
              <Text style={styles.agreementText}>
                I have read and agree to the Terms of Use and acknowledge the Privacy Policy and
                CCTV/Data Notice.
              </Text>
            </Pressable>
            <Pressable
              disabled={!agreed}
              style={[styles.button, !agreed && styles.disabled]}
              onPress={() => {
                localStorage.setItem("ecobarangay_mobile_terms_v1", "accepted");
                router.replace("/login");
              }}
            >
              <Text style={styles.buttonText}>Agree and Continue</Text>
            </Pressable>
            <Text style={styles.note}>
              You'll sign in or create your EcoBarangay account on the next screen.
            </Text>
            <Text style={styles.note}>
              By continuing, you confirm that the information you provide will be accurate and that
              you will use EcoBarangay responsibly.
            </Text>
          </View>
        </ScrollView>
      </SafeAreaView>
    </ForestBackground>
  );
}

function createStyles(theme: AppTheme) {
  const { colors, shadows, literal } = theme;
  return StyleSheet.create({
    page: { flex: 1 },
    content: { padding: 14, paddingBottom: 30 },
    panel: {
      padding: 22,
      borderRadius: 26,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      ...shadows.glass,
    },
    back: {
      width: 38,
      height: 38,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.borderStrong,
      backgroundColor: colors.surfaceSoft,
      alignItems: "center",
      justifyContent: "center",
    },
    backText: { fontSize: 20, color: colors.limeSoft },
    title: { fontSize: 28, fontWeight: "900", color: literal("#fff", "text"), marginTop: 24 },
    subtitle: { fontSize: 13, color: colors.muted, marginTop: 7, marginBottom: 18 },
    body: { fontSize: 14, lineHeight: 22, color: literal("rgba(255,255,255,0.78)", "text") },
    strong: { fontWeight: "800" },
    section: { marginTop: 18 },
    heading: { fontSize: 15, fontWeight: "800", color: colors.limeSoft, marginBottom: 6 },
    links: { flexDirection: "row", flexWrap: "wrap", gap: 13, marginTop: 23 },
    link: {
      color: colors.limeSoft,
      fontWeight: "800",
      textDecorationLine: "underline",
      fontSize: 13,
    },
    agreement: {
      flexDirection: "row",
      gap: 11,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSoft,
      borderRadius: 12,
      padding: 14,
      marginTop: 25,
    },
    checkbox: {
      width: 20,
      height: 20,
      borderWidth: 2,
      borderColor: colors.lime,
      borderRadius: 4,
      alignItems: "center",
      justifyContent: "center",
    },
    checked: { backgroundColor: colors.green },
    check: { color: "#fff", fontWeight: "900", lineHeight: 16 },
    agreementText: {
      flex: 1,
      color: literal("rgba(255,255,255,0.78)", "text"),
      fontSize: 14,
      lineHeight: 21,
    },
    button: {
      height: 56,
      borderRadius: 14,
      backgroundColor: colors.lime,
      alignItems: "center",
      justifyContent: "center",
      marginTop: 20,
    },
    disabled: { opacity: 0.5 },
    buttonText: { color: literal("#14301a", "text"), fontWeight: "900", fontSize: 16 },
    note: { textAlign: "center", color: colors.muted, fontSize: 12, lineHeight: 18, marginTop: 11 },
  });
}
