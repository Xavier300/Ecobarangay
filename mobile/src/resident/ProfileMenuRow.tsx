import { Pressable, StyleSheet, Text, View } from "react-native";
import { useThemedStyles } from "../appearance/useTheme";
import { GlassHighlight } from "../components/ResidentGlass";
import { ProfileIcon, type ProfileIconName } from "../components/ProfileIcon";
import type { AppTheme } from "../theme";

export function ProfileMenuRow({
  label,
  icon,
  onPress,
  detail,
  destructive = false,
}: {
  label: string;
  icon: ProfileIconName;
  onPress: () => void;
  detail?: string;
  destructive?: boolean;
}) {
  const { styles, residentColors } = useThemedStyles(createStyles);
  const color = destructive ? residentColors.danger : residentColors.ink;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${label}, ${detail}` : label}
      style={({ pressed }) => [
        styles.row,
        destructive && styles.destructive,
        pressed && styles.pressed,
      ]}
    >
      <GlassHighlight radius={999} />
      <View style={styles.icon}>
        <ProfileIcon name={icon} color={color} />
      </View>
      <Text style={[styles.label, { color }]}>{label}</Text>
      {!!detail && <Text style={styles.detail}>{detail}</Text>}
      {!destructive && <ProfileIcon name="chevron" color={residentColors.muted} size={18} />}
    </Pressable>
  );
}
function createStyles({ residentColors, residentGlass, colors }: AppTheme) {
  return StyleSheet.create({
    row: {
      ...residentGlass,
      minHeight: 56,
      borderRadius: 26,
      paddingVertical: 12,
      paddingHorizontal: 14,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      marginBottom: 8,
    },
    icon: { width: 28, alignItems: "center" },
    label: { flex: 1, fontSize: 13, fontWeight: "700" },
    detail: { flexShrink: 1, maxWidth: "32%", fontSize: 12, color: residentColors.muted },
    destructive: { borderColor: colors.dangerSurface, backgroundColor: colors.dangerSurface },
    pressed: { opacity: 0.82 },
  });
}
