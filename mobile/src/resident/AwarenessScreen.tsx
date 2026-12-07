import { useEffect, useMemo, useState } from "react";
import {
  AppState,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { useAuth } from "../auth/AuthProvider";
import { collectionPolicyDetails, collectionPolicyTitle } from "../shared/collectionPolicy";
import { useThemedStyles } from "../appearance/useTheme";
import { ChoiceChip, PrimaryButton, ScreenHeading, SectionTitle } from "../components/EcoUi";
import { GlassHighlight } from "../components/ResidentGlass";
import { ProfileIcon } from "../components/ProfileIcon";
import { ProfileMenuRow } from "./ProfileMenuRow";
import { AwarenessAccordion } from "./AwarenessAccordion";
import { contactBarangay } from "./contactBarangay";
import {
  awarenessCategories,
  guidanceReminder,
  householdGuides,
  legalGuides,
  legalQualification,
  lawSources,
  safeReportingSteps,
  searchWasteItems,
  specialGuides,
  weeklyTip,
} from "./awarenessContent";
import type { AppTheme } from "../theme";

export function AwarenessScreen({
  onBack,
  onSchedule,
  onCompliance,
  onReport,
}: {
  onBack: () => void;
  onSchedule: () => void;
  onCompliance: () => void;
  onReport?: () => void;
}) {
  const { styles, residentColors, isDark } = useThemedStyles(createStyles);
  const { offline } = useAuth();
  const [section, setSection] = useState<"guides" | "laws">("guides");
  const [expanded, setExpanded] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [tip, setTip] = useState(weeklyTip);
  const [sourceError, setSourceError] = useState("");
  const results = useMemo(() => searchWasteItems(query), [query]);
  useEffect(() => {
    const refresh = () => setTip(weeklyTip());
    const timer = setInterval(refresh, 60_000);
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "active") refresh();
    });
    return () => {
      clearInterval(timer);
      listener.remove();
    };
  }, []);
  function toggle(id: string) {
    setExpanded((current) => (current === id ? null : id));
  }
  async function openSource(url: string) {
    setSourceError("");
    if (offline) {
      setSourceError(
        "Connect to the internet to open external law sources. The summaries remain available offline.",
      );
      return;
    }
    try {
      await Linking.openURL(url);
    } catch {
      setSourceError(
        "Could not open the law source. Check your internet connection and try again.",
      );
    }
  }
  const sourceButton = (key: keyof typeof lawSources, label = "Open law source") => (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${label}: ${lawSources[key].title}`}
      onPress={() => void openSource(lawSources[key].url)}
      style={({ pressed }) => [styles.source, pressed && styles.pressed]}
    >
      <Text style={styles.link}>{label}</Text>
      <ProfileIcon name="chevron" size={18} color={residentColors.green} />
    </Pressable>
  );
  return (
    <View style={styles.page}>
      <View style={styles.header}>
        <ScreenHeading
          title="Eco Tips & Awareness"
          onBack={onBack}
          appearance="light"
          backTargetSize={48}
        />
      </View>
      <View style={styles.tabs}>
        <ChoiceChip
          label="Guides"
          minTouchHeight={48}
          selected={section === "guides"}
          onPress={() => setSection("guides")}
          appearance="light"
        />
        <ChoiceChip
          label="Laws & Reporting"
          minTouchHeight={48}
          selected={section === "laws"}
          onPress={() => setSection("laws")}
          appearance="light"
        />
      </View>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        {offline && (
          <Text style={styles.note}>
            Offline: bundled guides, search, tips and legal summaries are available. External source
            links need internet.
          </Text>
        )}
        {section === "guides" ? (
          <>
            <LinearGradient
              colors={
                isDark ? ["#286443", "#174d32", "#103d29"] : ["#f6fbf3", "#e8f5e4", "#dcefd6"]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.feature}
            >
              <GlassHighlight radius={30} />
              <View style={styles.featureLabel}>
                <ProfileIcon name="bulb" color={residentColors.green} />
                <Text style={styles.eyebrow}>TIP OF THE WEEK</Text>
              </View>
              <Text style={styles.featureTitle}>{tip.title}</Text>
              <Text style={styles.body}>{tip.detail}</Text>
            </LinearGradient>
            <SectionTitle appearance="light">Where does this item go?</SectionTitle>
            <View style={styles.search}>
              <ProfileIcon name="search" color={residentColors.muted} />
              <TextInput
                style={styles.input}
                value={query}
                onChangeText={setQuery}
                placeholder="Search waste items..."
                placeholderTextColor={residentColors.muted}
                accessibilityLabel="Search waste items"
                autoCorrect={false}
                maxLength={100}
                returnKeyType="search"
              />
              {!!query && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Clear waste search"
                  onPress={() => setQuery("")}
                  style={styles.clear}
                >
                  <ProfileIcon name="close" color={residentColors.ink} size={20} />
                </Pressable>
              )}
            </View>
            {!query.trim() ? (
              <Text style={styles.note}>
                Try bottles, sachets, batteries or diapers. Results use a bundled household guide;
                local acceptance may differ.
              </Text>
            ) : (
              <>
                <Text style={styles.note} accessibilityLiveRegion="polite">
                  {results.length
                    ? `${results.length} ${results.length === 1 ? "item" : "items"} found`
                    : "No matching item. Try a simpler name or ask your Barangay/LGU; do not guess for unknown or hazardous waste."}
                </Text>
                {results.map((item) => {
                  const category = awarenessCategories.find((value) => value.id === item.category)!;
                  return (
                    <View key={item.name} style={styles.result}>
                      <GlassHighlight radius={24} />
                      <View style={styles.resultHeading}>
                        <ProfileIcon
                          name={category.icon}
                          color={isDark ? category.darkColor : category.lightColor}
                        />
                        <Text style={styles.title}>{item.name}</Text>
                      </View>
                      <Text style={styles.category}>{category.title}</Text>
                      <Text style={styles.body}>{item.preparation}</Text>
                      {!!item.warning && (
                        <Text style={styles.warning}>Handling note: {item.warning}</Text>
                      )}
                    </View>
                  );
                })}
              </>
            )}
            <SectionTitle appearance="light">Waste Segregation</SectionTitle>
            <Text accessibilityRole="header" style={styles.title}>
              {collectionPolicyTitle}
            </Text>
            <Text style={styles.note}>{collectionPolicyDetails}</Text>
            <Text style={styles.note}>
              Choose a waste group for examples and preparation steps.
            </Text>
            {awarenessCategories.map((category) => (
              <AwarenessAccordion
                key={category.id}
                title={category.title}
                icon={category.icon}
                color={isDark ? category.darkColor : category.lightColor}
                expanded={expanded === category.id}
                onToggle={() => toggle(category.id)}
              >
                <Text style={styles.eyebrow}>BELONGS HERE</Text>
                <Text style={styles.body}>{category.belongs}</Text>
                <Text style={styles.eyebrow}>PREPARE IT</Text>
                <Text style={styles.body}>{category.prepare}</Text>
                <Text style={styles.eyebrow}>DO NOT INCLUDE</Text>
                <Text style={styles.body}>{category.exclude}</Text>
              </AwarenessAccordion>
            ))}
            <SectionTitle appearance="light">How to Prepare Waste</SectionTitle>
            {householdGuides.map((guide) => (
              <AwarenessAccordion
                key={guide.id}
                title={guide.title}
                icon={guide.icon}
                expanded={expanded === guide.id}
                onToggle={() => toggle(guide.id)}
              >
                {guide.steps.map((step, index) => (
                  <Text key={step} style={styles.body}>
                    {index + 1}. {step}
                  </Text>
                ))}
              </AwarenessAccordion>
            ))}
            <SectionTitle appearance="light">Special Waste Safety</SectionTitle>
            <Text style={styles.note}>
              Keep these separate. Contact the Barangay/LGU or appropriate authority for authorized
              disposal arrangements.
            </Text>
            {specialGuides.map((guide) => (
              <AwarenessAccordion
                key={guide.title}
                title={guide.title}
                icon="warning"
                color={isDark ? "#ffc281" : "#a94c09"}
                expanded={expanded === guide.title}
                onToggle={() => toggle(guide.title)}
              >
                <Text style={styles.body}>{guide.detail}</Text>
              </AwarenessAccordion>
            ))}
            <SectionTitle appearance="light">Quick Actions</SectionTitle>
            <ProfileMenuRow label="View Collection Schedule" icon="schedule" onPress={onSchedule} />
            <ProfileMenuRow label="Open Self-Compliance" icon="forms" onPress={onCompliance} />
            {onReport && (
              <ProfileMenuRow label="Report Illegal Dumping" icon="warning" onPress={onReport} />
            )}
            <ProfileMenuRow label="Contact Barangay" icon="contact" onPress={contactBarangay} />
            <Text style={styles.note}>
              These actions open existing Resident features. Collection information follows the last
              loaded schedule; reports and forms keep their existing saved-action and
              synchronization rules.
            </Text>
          </>
        ) : (
          <>
            <SectionTitle appearance="light">Laws & Reporting</SectionTitle>
            <Text style={styles.note}>
              Bundled summaries of prohibited activities. Applicable penalties depend on the offense
              and current regulations.
            </Text>
            <Text style={styles.note}>{legalQualification}</Text>
            {legalGuides.map((guide, index) => (
              <AwarenessAccordion
                key={guide.title}
                title={guide.title}
                icon="privacy"
                expanded={expanded === `law-${index}`}
                onToggle={() => toggle(`law-${index}`)}
              >
                <Text style={styles.eyebrow}>PROHIBITED ACTIVITY</Text>
                <Text style={styles.body}>{guide.activity}</Text>
                <Text style={styles.eyebrow}>LEGAL BASIS</Text>
                <Text style={styles.body}>{guide.basis}</Text>
                <Text style={styles.eyebrow}>PENALTY INFORMATION</Text>
                <Text style={styles.body}>{guide.penalty}</Text>
                <Text style={styles.note}>
                  {guide.source === "solidWaste"
                    ? "Base amounts apply upon conviction; verify current adjusted fines and applicable local ordinances with the Barangay/LGU."
                    : "A case-specific assessment is required; this summary does not quote a current fine."}
                </Text>
                {sourceButton(guide.source)}
              </AwarenessAccordion>
            ))}
            <SectionTitle appearance="light">Read the source laws</SectionTitle>
            {sourceButton("solidWaste", "Read RA 9003")}
            {sourceButton("cleanWater", "Read RA 9275")}
            {sourceButton("amendment", "Read RA 11898")}
            <Text style={styles.note}>External law pages require internet access.</Text>
            {!!sourceError && (
              <Text style={styles.error} accessibilityRole="alert">
                {sourceError}
              </Text>
            )}
            <LinearGradient
              colors={
                isDark ? ["#286443", "#174d32", "#103d29"] : ["#f6fbf3", "#e8f5e4", "#dcefd6"]
              }
              style={styles.feature}
            >
              <GlassHighlight radius={30} />
              <Text style={styles.featureTitle}>Report Illegal Dumping Safely</Text>
              {safeReportingSteps.map((step) => (
                <Text style={styles.body} key={step}>
                  {step}
                </Text>
              ))}
              {onReport && (
                <PrimaryButton
                  label="Report Illegal Dumping"
                  onPress={onReport}
                  appearance="light"
                />
              )}
            </LinearGradient>
          </>
        )}
        <Text style={styles.footer}>{guidanceReminder}</Text>
      </ScrollView>
    </View>
  );
}
function createStyles({ residentColors, residentGlass }: AppTheme) {
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: "transparent" },
    header: { width: "100%", maxWidth: 640, alignSelf: "center" },
    tabs: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 4,
      paddingHorizontal: 16,
      paddingBottom: 8,
      width: "100%",
      maxWidth: 640,
      alignSelf: "center",
    },
    content: { padding: 16, paddingBottom: 32, width: "100%", maxWidth: 640, alignSelf: "center" },
    feature: {
      borderRadius: 30,
      padding: 20,
      gap: 10,
      borderWidth: 1,
      borderColor: residentColors.border,
      marginBottom: 22,
    },
    featureLabel: { flexDirection: "row", alignItems: "center", gap: 10 },
    featureTitle: { color: residentColors.ink, fontWeight: "900", fontSize: 19 },
    title: { flex: 1, color: residentColors.ink, fontWeight: "800", fontSize: 14 },
    eyebrow: { color: residentColors.green, fontSize: 11, fontWeight: "800", letterSpacing: 0.6 },
    body: { color: residentColors.ink, fontSize: 13, lineHeight: 21 },
    note: { color: residentColors.muted, fontSize: 12, lineHeight: 19, marginBottom: 14 },
    search: {
      ...residentGlass,
      borderRadius: 24,
      flexDirection: "row",
      alignItems: "center",
      paddingLeft: 14,
      marginBottom: 10,
      gap: 10,
    },
    input: {
      flex: 1,
      minWidth: 0,
      minHeight: 48,
      paddingVertical: 12,
      color: residentColors.ink,
      fontSize: 14,
    },
    clear: { width: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
    result: { ...residentGlass, borderRadius: 24, padding: 16, gap: 8, marginBottom: 12 },
    resultHeading: { flexDirection: "row", alignItems: "center", gap: 10 },
    category: { color: residentColors.green, fontSize: 12, fontWeight: "700" },
    warning: { color: residentColors.ink, fontSize: 12, fontWeight: "600", lineHeight: 20 },
    source: {
      minHeight: 48,
      paddingVertical: 12,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    link: { flex: 1, color: residentColors.green, fontSize: 13, fontWeight: "700" },
    pressed: { opacity: 0.8 },
    error: { color: residentColors.danger, fontSize: 12, lineHeight: 20, marginBottom: 16 },
    footer: { color: residentColors.muted, fontSize: 12, lineHeight: 20, paddingVertical: 16 },
  });
}
