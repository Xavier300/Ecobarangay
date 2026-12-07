import type { ReactNode } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { useThemedStyles } from "../appearance/useTheme";
import { GlassHighlight } from "../components/ResidentGlass";
import { ProfileIcon, type ProfileIconName } from "../components/ProfileIcon";
import type { AppTheme } from "../theme";

export function AwarenessAccordion({
  title,
  icon,
  color,
  expanded,
  onToggle,
  children,
}: {
  title: string;
  icon: ProfileIconName;
  color?: string;
  expanded: boolean;
  onToggle: () => void;
  children: ReactNode;
}) {
  const { styles, residentColors } = useThemedStyles(createStyles);
  return (
    <View style={styles.surface}>
      <GlassHighlight radius={26} />
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={title}
        accessibilityHint="Show or hide this guide"
        accessibilityState={{ expanded }}
        aria-expanded={expanded}
        onPress={onToggle}
        style={({ pressed }) => [styles.trigger, pressed && styles.pressed]}
      >
        <ProfileIcon name={icon} color={color || residentColors.green} size={23} />
        <Text style={styles.title}>{title}</Text>
        <ProfileIcon
          name={expanded ? "chevronDown" : "chevron"}
          color={residentColors.muted}
          size={19}
        />
      </Pressable>
      {expanded && <View style={styles.details}>{children}</View>}
    </View>
  );
}
function createStyles({ residentColors, residentGlass }: AppTheme) {
  return StyleSheet.create({
    surface: { ...residentGlass, borderRadius: 26, marginBottom: 10 },
    trigger: {
      minHeight: 56,
      paddingHorizontal: 16,
      paddingVertical: 14,
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    title: { flex: 1, color: residentColors.ink, fontSize: 14, fontWeight: "800" },
    details: { paddingHorizontal: 18, paddingBottom: 18, gap: 8 },
    pressed: { opacity: 0.8 },
  });
}
