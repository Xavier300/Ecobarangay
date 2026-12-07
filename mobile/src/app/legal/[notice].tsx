import { useThemedStyles } from "../../appearance/useTheme";
import type { AppTheme } from "../../theme";
import { router, useLocalSearchParams } from "expo-router";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { notices, type NoticeKey } from "../../legal/notices";
import { ForestBackground } from "../../components/ForestBackground";

export default function LegalNotice() {
  const { styles } = useThemedStyles(createStyles);

  const { notice } = useLocalSearchParams<{ notice: string }>();
  const key = typeof notice === "string" && notice in notices ? (notice as NoticeKey) : null;
  const content = key ? notices[key] : null;
  return (
    <ForestBackground>
      <SafeAreaView style={styles.page}>
        <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
          <View style={styles.panel}>
            <Pressable onPress={() => router.back()} accessibilityRole="button" style={styles.back}>
              <Text style={styles.backText}>← Back to EcoBarangay</Text>
            </Pressable>
            <Text style={styles.title}>{content?.title || "Notice unavailable"}</Text>
            {content && (
              <>
                <Text style={styles.intro}>{content.intro}</Text>
                {content.sections.map(([heading, body]) => (
                  <View key={heading} style={styles.section}>
                    <Text style={styles.heading}>{heading}</Text>
                    <Text style={styles.body}>{body}</Text>
                  </View>
                ))}
                <Text style={styles.body}>{content.footer}</Text>
                <View style={styles.links}>
                  {(Object.keys(notices) as NoticeKey[])
                    .filter((item) => item !== key)
                    .map((item) => (
                      <Pressable
                        key={item}
                        onPress={() =>
                          router.push({ pathname: "/legal/[notice]", params: { notice: item } })
                        }
                      >
                        <Text style={styles.link}>{notices[item].title}</Text>
                      </Pressable>
                    ))}
                </View>
              </>
            )}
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
    content: { padding: 14, paddingBottom: 36 },
    panel: {
      padding: 22,
      borderRadius: 26,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      ...shadows.glass,
    },
    back: { alignSelf: "flex-start", paddingVertical: 8 },
    backText: { color: colors.limeSoft, fontWeight: "800", fontSize: 14 },
    title: { color: literal("#fff", "text"), fontSize: 29, fontWeight: "900", marginTop: 20 },
    intro: { color: colors.muted, fontSize: 15, lineHeight: 23, marginTop: 10 },
    section: { marginTop: 23 },
    heading: { color: colors.limeSoft, fontSize: 17, fontWeight: "800", marginBottom: 6 },
    body: { color: colors.muted, fontSize: 14, lineHeight: 22 },
    links: { flexDirection: "row", flexWrap: "wrap", gap: 18, marginTop: 28 },
    link: { color: colors.limeSoft, fontWeight: "800", textDecorationLine: "underline" },
  });
}
