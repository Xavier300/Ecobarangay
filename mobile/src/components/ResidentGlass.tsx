import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

export function ResidentBackdrop({ children }: { children: ReactNode }) {
  const { styles, backdrop } = useThemedStyles(createStyles);

  return (
    <View style={styles.background}>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
        style={[StyleSheet.absoluteFill, styles.clipped]}
      >
        <LinearGradient
          colors={backdrop}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
        <LinearGradient
          colors={["rgba(94,196,126,0.06)", "rgba(94,196,126,0)"]}
          style={styles.refraction}
        />
        <View style={styles.leaf} />
        <View style={styles.secondLeaf} />
      </View>
      {children}
    </View>
  );
}

// Decorative layers never intercept presses, drags, or accessibility focus.
export function GlassHighlight({ radius = 20, dark = false }: { radius?: number; dark?: boolean }) {
  const { styles } = useThemedStyles(createStyles);

  return (
    <View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.edge,
        dark && styles.darkEdge,
        {
          left: radius >= 100 ? "34%" : Math.max(radius, 20),
          right: radius >= 100 ? "34%" : Math.max(radius, 20),
        },
      ]}
    />
  );
}

function createStyles(theme: AppTheme) {
  const { literal } = theme;
  return StyleSheet.create({
    background: { flex: 1, backgroundColor: literal("#164523", "surface") },
    clipped: { overflow: "hidden" },
    refraction: {
      position: "absolute",
      top: -130,
      right: -100,
      width: 360,
      height: 360,
      borderRadius: 180,
      overflow: "hidden",
      transform: [{ rotate: "-25deg" }],
    },
    leaf: {
      position: "absolute",
      top: "36%",
      right: -36,
      width: 90,
      height: 230,
      borderRadius: 100,
      backgroundColor: literal("rgba(91,176,114,0.025)", "surface"),
      transform: [{ rotate: "38deg" }],
    },
    secondLeaf: {
      position: "absolute",
      bottom: 100,
      left: -45,
      width: 90,
      height: 180,
      borderRadius: 100,
      backgroundColor: literal("rgba(122,203,139,0.025)", "surface"),
      transform: [{ rotate: "-32deg" }],
    },
    edge: {
      position: "absolute",
      top: 0,
      left: 14,
      right: 14,
      height: 1,
      backgroundColor: literal("rgba(225,255,234,0.3)", "surface"),
    },
    darkEdge: { backgroundColor: literal("rgba(255,255,255,0.45)", "surface") },
  });
}
