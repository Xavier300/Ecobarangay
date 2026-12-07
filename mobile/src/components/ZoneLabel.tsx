import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { StyleSheet, Text, View } from "react-native";
import { canonicalServiceZone, zoneColor } from "../shared/serviceAreas";

export function ZoneLabel({ zone, notes }: { zone: string; notes?: string | null }) {
  const { styles } = useThemedStyles(createStyles);

  const label = canonicalServiceZone(zone) || "Zone not set";
  return (
    <View style={styles.row} accessibilityLabel={label}>
      <View
        style={[styles.dot, { backgroundColor: zoneColor(zone, notes) }]}
        accessibilityElementsHidden
        importantForAccessibility="no"
      />
      <Text style={styles.label}>{label}</Text>
    </View>
  );
}

function createStyles(theme: AppTheme) {
  const { residentColors, literal } = theme;
  return StyleSheet.create({
    row: { flexDirection: "row", alignItems: "center", gap: 8, flexShrink: 1 },
    dot: {
      width: 11,
      height: 11,
      borderRadius: 6,
      borderWidth: 1,
      borderColor: literal("rgba(255,255,255,0.5)", "border"),
    },
    label: { color: residentColors.ink, fontSize: 13, fontWeight: "800", flexShrink: 1 },
  });
}
