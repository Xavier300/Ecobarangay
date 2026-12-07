import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";

import { BrandLogo } from "./BrandLogo";

export function AuthPanelBackdrop() {
  const { styles, authColors } = useThemedStyles(createStyles);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <LinearGradient
        colors={[authColors.panelStart, authColors.panelMiddle, authColors.panelEnd]}
        locations={[0, 0.45, 1]}
        start={{ x: 0.05, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.panelShine} />
      <View style={styles.panelEdge} />
    </View>
  );
}

export function AuthBrand({ compact = false }: { compact?: boolean }) {
  const { styles } = useThemedStyles(createStyles);

  const tileSize = compact ? 46 : 48;
  return (
    <View style={styles.brandRow}>
      <LinearGradient
        colors={["rgba(255,255,255,0.18)", "rgba(255,255,255,0.075)"]}
        style={[styles.logoTile, { width: tileSize, height: tileSize }]}
      >
        <BrandLogo size={compact ? 34 : 37} />
      </LinearGradient>
      <Text style={[styles.brandName, compact && styles.brandNameCompact]}>
        Eco<Text style={styles.brandAccent}>Barangay</Text>
      </Text>
    </View>
  );
}

export function AuthBackButton({
  onPress,
  label = "Back",
}: {
  onPress: () => void;
  label?: string;
}) {
  const { styles } = useThemedStyles(createStyles);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.back, pressed && styles.pressed]}
      accessibilityRole="button"
      accessibilityLabel={label}
    >
      <Text style={styles.backText}>←</Text>
    </Pressable>
  );
}

export function AuthPrimaryButton({
  label,
  onPress,
  disabled = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
}) {
  const { styles, authColors } = useThemedStyles(createStyles);

  return (
    <Pressable
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.buttonWrap,
        disabled && styles.disabled,
        pressed && styles.pressed,
      ]}
      accessibilityRole="button"
    >
      <LinearGradient
        colors={[authColors.limeStart, authColors.limeEnd]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={styles.button}
      >
        <View pointerEvents="none" style={styles.buttonHighlight} />
        <Text style={styles.buttonText}>{label}</Text>
      </LinearGradient>
    </Pressable>
  );
}

export function AuthFooterPill({ children }: { children: ReactNode }) {
  const { styles } = useThemedStyles(createStyles);

  return <View style={styles.footerPill}>{children}</View>;
}

function createStyles(theme: AppTheme) {
  const { colors, authColors, shadows, literal } = theme;
  return StyleSheet.create({
    panelShine: {
      position: "absolute",
      width: 300,
      height: 190,
      borderRadius: 170,
      top: -130,
      left: -20,
      backgroundColor: authColors.panelHighlight,
    },
    panelEdge: {
      position: "absolute",
      top: 0,
      right: 18,
      left: 18,
      height: 1,
      backgroundColor: literal("rgba(255,255,255,0.22)", "surface"),
    },
    brandRow: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 22 },
    logoTile: {
      borderRadius: 14,
      borderWidth: 1,
      borderColor: literal("rgba(255,255,255,0.19)", "border"),
      alignItems: "center",
      justifyContent: "center",
      ...shadows.authGlass,
    },
    brandName: {
      color: literal("#fff", "text"),
      fontSize: 22,
      fontWeight: "900",
      letterSpacing: -0.7,
    },
    brandNameCompact: { fontSize: 21 },
    brandAccent: { color: colors.limeSoft },
    back: {
      width: 42,
      height: 42,
      borderRadius: 13,
      borderWidth: 1,
      borderColor: literal("rgba(255,255,255,0.22)", "border"),
      backgroundColor: authColors.control,
      alignItems: "center",
      justifyContent: "center",
    },
    backText: { color: literal("#fff", "text"), fontSize: 20 },
    buttonWrap: { marginTop: 23, borderRadius: 14, ...shadows.authGlow },
    button: {
      height: 54,
      overflow: "hidden",
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
    },
    buttonHighlight: {
      position: "absolute",
      top: 0,
      right: 12,
      left: 12,
      height: 1,
      backgroundColor: literal("rgba(255,255,255,0.55)", "surface"),
    },
    buttonText: { color: authColors.buttonInk, fontSize: 16, fontWeight: "900" },
    footerPill: {
      marginTop: 22,
      padding: 12,
      borderWidth: 1,
      borderColor: literal("rgba(255,255,255,0.15)", "border"),
      borderRadius: 999,
      backgroundColor: authColors.footer,
      alignItems: "center",
    },
    disabled: { opacity: 0.58 },
    pressed: { transform: [{ scale: 0.985 }], opacity: 0.94 },
  });
}
