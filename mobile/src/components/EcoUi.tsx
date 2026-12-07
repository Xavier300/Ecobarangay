import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { LinearGradient } from "expo-linear-gradient";

import { GlassHighlight } from "./ResidentGlass";

type Appearance = "dark" | "light";

export function PrimaryButton({
  label,
  onPress,
  disabled = false,
  secondary = false,
  appearance = "dark",
}: {
  label: string;
  onPress: () => void | Promise<void>;
  disabled?: boolean;
  secondary?: boolean;
  appearance?: Appearance;
}) {
  const { styles } = useThemedStyles(createStyles);

  const light = appearance === "light";
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        light && styles.buttonLight,
        secondary && styles.secondary,
        light && secondary && styles.secondaryLight,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      {light && secondary && <GlassHighlight radius={14} />}
      {secondary ? (
        <Text style={[styles.buttonText, styles.secondaryText, light && styles.secondaryTextLight]}>
          {label}
        </Text>
      ) : (
        <LinearGradient colors={["#b9ed7b", "#9ee82f"]} style={styles.buttonGradient}>
          {light && <GlassHighlight radius={14} dark />}
          <Text style={[styles.primaryButtonText, light && styles.primaryButtonTextLight]}>
            {label}
          </Text>
        </LinearGradient>
      )}
    </Pressable>
  );
}
export function SectionTitle({
  children,
  appearance = "dark",
}: {
  children: ReactNode;
  appearance?: Appearance;
}) {
  const { styles } = useThemedStyles(createStyles);

  return (
    <Text style={[styles.sectionTitle, appearance === "light" && styles.sectionTitleLight]}>
      {children}
    </Text>
  );
}
export function EcoCard({
  children,
  style,
  appearance = "dark",
}: {
  children: ReactNode;
  style?: object;
  appearance?: Appearance;
}) {
  const { styles } = useThemedStyles(createStyles);

  return (
    <View style={[styles.card, appearance === "light" && styles.cardLight, style]}>
      {appearance === "light" && <GlassHighlight />}
      {children}
    </View>
  );
}
export function ChoiceChip({
  label,
  selected,
  onPress,
  appearance = "dark",
  minTouchHeight,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
  appearance?: Appearance;
  minTouchHeight?: number;
}) {
  const { styles } = useThemedStyles(createStyles);

  const light = appearance === "light";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      style={({ pressed }) => [
        styles.chip,
        light && styles.chipLight,
        selected && styles.chipActive,
        light && selected && styles.chipActiveLight,
        minTouchHeight !== undefined && { minHeight: minTouchHeight, justifyContent: "center" },
        pressed && styles.pressed,
      ]}
    >
      {light && <GlassHighlight radius={999} dark={selected} />}
      <Text
        style={[
          styles.chipText,
          light && styles.chipTextLight,
          selected && styles.chipTextActive,
          light && selected && styles.chipTextActiveLight,
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}
export function ScreenHeading({
  title,
  onBack,
  action,
  appearance = "dark",
  backTargetSize = 38,
  backAccessibilityLabel = "Go back",
}: {
  title: string;
  onBack?: () => void;
  action?: ReactNode;
  appearance?: Appearance;
  backTargetSize?: number;
  backAccessibilityLabel?: string;
}) {
  const { styles } = useThemedStyles(createStyles);

  const light = appearance === "light";
  return (
    <View style={[styles.heading, light && styles.headingLight]}>
      <View style={styles.headingLeft}>
        {onBack && (
          <Pressable
            onPress={onBack}
            accessibilityRole="button"
            accessibilityLabel={backAccessibilityLabel}
            style={[
              styles.back,
              light && styles.backLight,
              { width: backTargetSize, height: backTargetSize },
            ]}
          >
            {light && <GlassHighlight radius={12} />}
            <Text style={[styles.backText, light && styles.backTextLight]}>←</Text>
          </Pressable>
        )}
        <Text style={[styles.headingTitle, light && styles.headingTitleLight]}>{title}</Text>
      </View>
      {action}
    </View>
  );
}
export function EmptyState({
  text,
  appearance = "dark",
}: {
  text: string;
  appearance?: Appearance;
}) {
  const { styles } = useThemedStyles(createStyles);

  const light = appearance === "light";
  return (
    <View style={[styles.stateCard, light && styles.stateCardLight]}>
      {light && <GlassHighlight />}
      <Text style={styles.stateIcon}>🍃</Text>
      <Text style={[styles.empty, light && styles.emptyLight]}>{text}</Text>
    </View>
  );
}
export function LoadingState({
  text = "Loading EcoBarangay...",
  appearance = "dark",
}: {
  text?: string;
  appearance?: Appearance;
}) {
  const { styles, colors, residentColors } = useThemedStyles(createStyles);

  const light = appearance === "light";
  return (
    <View style={[styles.stateCard, light && styles.stateCardLight]}>
      {light && <GlassHighlight />}
      <ActivityIndicator color={light ? residentColors.green : colors.lime} size="small" />
      <Text style={[styles.empty, light && styles.emptyLight]}>{text}</Text>
    </View>
  );
}
export function ErrorState({ text, onRetry }: { text: string; onRetry?: () => void }) {
  const { styles } = useThemedStyles(createStyles);

  return (
    <View style={[styles.stateCard, styles.errorState]}>
      <Text style={styles.stateIcon}>!</Text>
      <Text style={styles.errorText}>{text}</Text>
      {onRetry && <PrimaryButton label="Try again" onPress={onRetry} secondary />}
    </View>
  );
}

function createStyles(theme: AppTheme) {
  const { colors, residentColors, residentGlass, shadows, literal } = theme;
  return StyleSheet.create({
    button: {
      minHeight: 52,
      borderRadius: 14,
      alignItems: "center",
      justifyContent: "center",
      overflow: "hidden",
      ...shadows.glow,
    },
    buttonGradient: {
      minHeight: 52,
      width: "100%",
      alignItems: "center",
      justifyContent: "center",
      paddingHorizontal: 15,
    },
    buttonLight: {
      borderRadius: 999,
      shadowOpacity: 0,
      shadowRadius: 0,
      shadowOffset: { width: 0, height: 0 },
      elevation: 0,
    },
    primaryButtonText: {
      color: literal("#14301a", "text"),
      fontSize: 14,
      fontWeight: "900",
      textAlign: "center",
    },
    primaryButtonTextLight: { color: literal("#14301a", "text") },
    buttonText: {
      color: literal("#fff", "text"),
      fontSize: 14,
      fontWeight: "800",
      textAlign: "center",
    },
    secondary: {
      backgroundColor: colors.surfaceStrong,
      borderWidth: 1,
      borderColor: colors.borderStrong,
      shadowOpacity: 0,
      elevation: 0,
    },
    secondaryText: { color: colors.limeSoft },
    secondaryLight: { ...residentGlass },
    secondaryTextLight: { color: residentColors.green },
    disabled: { opacity: 0.5 },
    pressed: { transform: [{ scale: 0.985 }], opacity: 0.92 },
    sectionTitle: {
      color: colors.limeSoft,
      fontSize: 12,
      fontWeight: "800",
      letterSpacing: 0.6,
      textTransform: "uppercase",
      marginBottom: 10,
    },
    sectionTitleLight: { color: residentColors.muted },
    card: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 20,
      padding: 16,
      marginBottom: 11,
      ...shadows.glass,
    },
    cardLight: {
      ...residentGlass,
      borderRadius: 26,
      padding: 18,
    },
    chip: {
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 999,
      backgroundColor: colors.surfaceSoft,
      paddingHorizontal: 13,
      paddingVertical: 9,
      marginRight: 7,
      marginBottom: 7,
    },
    chipActive: {
      backgroundColor: literal("rgba(158,232,47,0.2)", "surface"),
      borderColor: colors.lime,
    },
    chipText: { color: colors.muted, fontSize: 12, fontWeight: "800" },
    chipTextActive: { color: colors.limeSoft },
    chipLight: { backgroundColor: residentColors.surface, borderColor: residentColors.border },
    chipActiveLight: {
      backgroundColor: residentColors.greenSoft,
      borderColor: literal("rgba(185,237,123,0.48)", "border"),
    },
    chipTextLight: { color: residentColors.muted },
    chipTextActiveLight: { color: residentColors.green },
    heading: {
      backgroundColor: literal("rgba(10,31,18,0.96)", "surface"),
      borderBottomWidth: 1,
      borderColor: colors.border,
      paddingHorizontal: 16,
      paddingVertical: 12,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    headingLight: {
      backgroundColor: "transparent",
      borderBottomWidth: 0,
      paddingVertical: 18,
    },
    headingLeft: { flexDirection: "row", alignItems: "center", gap: 12, flexShrink: 1 },
    headingTitle: { color: colors.ink, fontSize: 17, fontWeight: "800" },
    headingTitleLight: { color: residentColors.ink, fontWeight: "900", flexShrink: 1 },
    back: {
      width: 38,
      height: 38,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 12,
      alignItems: "center",
      justifyContent: "center",
    },
    backText: { color: colors.limeSoft, fontSize: 18 },
    backLight: {
      borderRadius: 19,
      borderColor: residentColors.border,
      backgroundColor: residentColors.surface,
    },
    backTextLight: { color: residentColors.ink },
    stateCard: {
      alignItems: "center",
      gap: 10,
      padding: 22,
      marginVertical: 10,
      borderRadius: 20,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSoft,
    },
    stateIcon: { color: colors.lime, fontSize: 24, fontWeight: "900" },
    empty: {
      color: colors.muted,
      fontSize: 13,
      lineHeight: 20,
      textAlign: "center",
    },
    stateCardLight: { ...residentGlass },
    emptyLight: { color: residentColors.muted },
    errorState: {
      borderColor: literal("rgba(255,180,184,0.26)", "border"),
      backgroundColor: colors.dangerSurface,
    },
    errorText: { color: colors.danger, fontSize: 13, lineHeight: 20, textAlign: "center" },
  });
}
