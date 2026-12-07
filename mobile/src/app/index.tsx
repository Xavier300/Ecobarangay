import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { LinearGradient } from "expo-linear-gradient";
import { Redirect, router } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import { useEffect, useRef } from "react";
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../auth/AuthProvider";
import { destinationForRole } from "../auth/roles";
import { BrandLogo } from "../components/BrandLogo";
import { ErrorState, LoadingState } from "../components/EcoUi";
import { ForestBackground } from "../components/ForestBackground";

import { OfflineStatus } from "../components/OfflineStatus";

const features = [
  { icon: { ios: "calendar", android: "calendar_month" }, label: "Schedules" },
  { icon: { ios: "exclamationmark.triangle", android: "warning" }, label: "Reports" },
  { icon: { ios: "video", android: "videocam" }, label: "CCTV" },
  { icon: { ios: "checklist", android: "assignment_turned_in" }, label: "Compliance" },
  { icon: { ios: "leaf", android: "eco" }, label: "Awareness" },
] satisfies ReadonlyArray<{ icon: SymbolViewProps["name"]; label: string }>;

export default function Index() {
  const { styles, colors, isDark } = useThemedStyles(createStyles);

  const { role, user, error, refreshRole, signOut } = useAuth();
  const { height, width } = useWindowDimensions();
  const isNarrow = width <= 540;
  const isShort = height <= 660;
  const entrance = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    Animated.timing(entrance, { toValue: 1, duration: 620, useNativeDriver: true }).start();
  }, [entrance]);

  if (!user) {
    return (
      <ForestBackground variant="splash">
        <StatusBar style={isDark ? "light" : "dark"} />
        <SafeAreaView style={styles.safeArea}>
          <ScrollView
            contentContainerStyle={[
              styles.content,
              isNarrow && styles.contentNarrow,
              isShort && styles.contentShort,
            ]}
            showsVerticalScrollIndicator={false}
          >
            <Animated.View
              style={[
                styles.welcomeShadow,
                {
                  opacity: entrance,
                  transform: [
                    {
                      translateY: entrance.interpolate({
                        inputRange: [0, 1],
                        outputRange: [12, 0],
                      }),
                    },
                    {
                      scale: entrance.interpolate({ inputRange: [0, 1], outputRange: [0.985, 1] }),
                    },
                  ],
                },
              ]}
            >
              <View
                style={[
                  styles.welcome,
                  isNarrow && styles.welcomeNarrow,
                  isShort && styles.welcomeShort,
                ]}
              >
                <LinearGradient
                  pointerEvents="none"
                  colors={["rgba(255,255,255,0.12)", "rgba(255,255,255,0.035)"]}
                  locations={[0, 0.6]}
                  start={{ x: 0.05, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <View pointerEvents="none" style={styles.topShine} />
                <View pointerEvents="none" style={styles.topEdge} />
                <LinearGradient
                  colors={["rgba(255,255,255,0.16)", "rgba(255,255,255,0.07)"]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={[styles.logoTile, isNarrow && styles.logoTileNarrow]}
                >
                  <BrandLogo size={isNarrow ? 44 : 50} />
                </LinearGradient>
                <Text
                  style={[
                    styles.brand,
                    isNarrow && styles.brandNarrow,
                    isShort && styles.brandShort,
                  ]}
                >
                  Eco<Text style={styles.brandAccent}>Barangay</Text>
                </Text>
                <Text style={[styles.subtitle, isShort && styles.subtitleShort]}>
                  Your community&apos;s smart platform for waste collection monitoring and illegal
                  dumping reporting.
                </Text>
                <View
                  accessibilityLabel="EcoBarangay features"
                  style={[
                    styles.features,
                    isNarrow && styles.featuresNarrow,
                    isShort && styles.featuresShort,
                  ]}
                >
                  {features.map(({ icon, label }) => (
                    <View
                      key={label}
                      style={[styles.featureChip, isNarrow && styles.featureChipNarrow]}
                    >
                      <SymbolView
                        name={icon}
                        size={17}
                        tintColor={colors.limeSoft}
                        style={styles.featureIcon}
                      />
                      <Text style={styles.featureText}>{label}</Text>
                    </View>
                  ))}
                </View>
                <Pressable
                  accessibilityRole="button"
                  onPress={() =>
                    router.push(
                      localStorage.getItem("ecobarangay_mobile_terms_v1") === "accepted"
                        ? "/login"
                        : "/terms",
                    )
                  }
                  style={({ pressed }) => [
                    styles.actionWrap,
                    isNarrow && styles.actionWrapNarrow,
                    isShort && styles.actionWrapShort,
                    pressed && styles.pressed,
                  ]}
                >
                  <LinearGradient colors={["#9ee82f", "#9ee82f"]} style={styles.getStarted}>
                    <Text style={styles.getStartedText}>Get Started</Text>
                    <Text style={styles.arrow}>→</Text>
                  </LinearGradient>
                </Pressable>
                <Text
                  style={[
                    styles.footer,
                    isNarrow && styles.footerNarrow,
                    isShort && styles.footerShort,
                  ]}
                >
                  Powered by EcoBarangay
                </Text>
              </View>
            </Animated.View>
          </ScrollView>
        </SafeAreaView>
      </ForestBackground>
    );
  }

  const destination = destinationForRole(role);
  if (destination) return <Redirect href={destination} />;
  return (
    <ForestBackground>
      <SafeAreaView style={styles.statePage}>
        <OfflineStatus />
        {error ? (
          <ErrorState text={error} onRetry={() => void refreshRole()} />
        ) : (
          <LoadingState text="Checking your latest EcoBarangay role..." />
        )}
        {!!error && (
          <Pressable onPress={() => void signOut()} style={styles.signOut}>
            <Text style={styles.signOutText}>Sign out</Text>
          </Pressable>
        )}
      </SafeAreaView>
    </ForestBackground>
  );
}

function createStyles(theme: AppTheme) {
  const { colors, shadows, literal } = theme;
  return StyleSheet.create({
    safeArea: { flex: 1 },
    content: { flexGrow: 1, justifyContent: "center", paddingHorizontal: 20, paddingVertical: 30 },
    contentNarrow: { padding: 16 },
    contentShort: { justifyContent: "flex-start" },
    welcomeShadow: {
      width: "100%",
      maxWidth: 510,
      alignSelf: "center",
      borderRadius: 32,
      ...shadows.authGlass,
    },
    welcome: {
      width: "100%",
      alignItems: "center",
      overflow: "hidden",
      paddingHorizontal: 44,
      paddingTop: 44,
      paddingBottom: 29,
      borderRadius: 32,
      borderWidth: 1,
      borderColor: literal("rgba(255,255,255,0.14)", "border"),
    },
    welcomeNarrow: {
      paddingHorizontal: 20,
      paddingTop: 35,
      paddingBottom: 24,
      borderRadius: 26,
    },
    welcomeShort: { paddingTop: 25, paddingBottom: 20 },
    topShine: {
      position: "absolute",
      top: -125,
      width: 370,
      height: 250,
      borderRadius: 190,
      backgroundColor: literal("rgba(224,255,214,0.09)", "surface"),
    },
    topEdge: {
      position: "absolute",
      top: 0,
      right: 26,
      left: 26,
      height: 1,
      backgroundColor: literal("rgba(255,255,255,0.13)", "surface"),
    },
    logoTile: {
      width: 88,
      height: 88,
      borderRadius: 23,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: literal("rgba(255,255,255,0.19)", "border"),
      ...shadows.authGlass,
    },
    logoTileNarrow: { width: 78, height: 78, borderRadius: 20 },
    brand: {
      marginTop: 25,
      color: literal("#fff", "text"),
      fontSize: 48,
      lineHeight: 54,
      fontWeight: "900",
      letterSpacing: -2.6,
      textAlign: "center",
    },
    brandNarrow: { marginTop: 22, fontSize: 36, lineHeight: 40, letterSpacing: -2 },
    brandShort: { marginTop: 17 },
    brandAccent: { color: colors.limeSoft },
    subtitle: {
      marginTop: 14,
      maxWidth: 370,
      color: literal("rgba(255,255,255,0.78)", "text"),
      fontSize: 14,
      lineHeight: 23,
      textAlign: "center",
    },
    subtitleShort: { marginTop: 8 },
    features: {
      width: "100%",
      maxWidth: 390,
      marginTop: 27,
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      gap: 10,
    },
    featuresNarrow: { maxWidth: 310, marginTop: 23, gap: 8 },
    featuresShort: { marginTop: 17 },
    featureChip: {
      width: 120,
      minHeight: 39,
      paddingHorizontal: 10,
      paddingVertical: 7,
      borderRadius: 999,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 7,
      borderWidth: 1,
      borderColor: literal("rgba(255,255,255,0.18)", "border"),
      backgroundColor: literal("rgba(255,255,255,0.085)", "surface"),
      shadowColor: "#001008",
      shadowOpacity: 0.11,
      shadowRadius: 15,
      shadowOffset: { width: 0, height: 5 },
      elevation: 0,
    },
    featureChipNarrow: { width: "auto", minWidth: 112, paddingHorizontal: 11 },
    featureIcon: { flexShrink: 0 },
    featureText: {
      color: literal("rgba(255,255,255,0.9)", "text"),
      fontSize: 12,
      fontWeight: "600",
    },
    actionWrap: { marginTop: 33, width: "100%", ...shadows.authGlow },
    actionWrapNarrow: { marginTop: 28 },
    actionWrapShort: { marginTop: 20 },
    getStarted: {
      height: 56,
      borderRadius: 999,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 9,
    },
    getStartedText: { color: literal("#0b291b", "text"), fontSize: 15.5, fontWeight: "800" },
    arrow: { color: literal("#0b291b", "text"), fontSize: 20, fontWeight: "800" },
    footer: {
      marginTop: 27,
      color: literal("rgba(255,255,255,0.48)", "text"),
      fontSize: 11,
      letterSpacing: 0.22,
    },
    footerNarrow: { marginTop: 23 },
    footerShort: { marginTop: 15 },
    pressed: { transform: [{ scale: 0.97 }], opacity: 0.96 },
    statePage: { flex: 1, justifyContent: "center", padding: 22 },
    signOut: { alignSelf: "center", padding: 12 },
    signOutText: { color: colors.limeSoft, fontWeight: "800" },
  });
}
