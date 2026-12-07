import { View, Text } from "react-native";
import { barangayToday, validateCollectionDate } from "../shared/complianceDate";
import { friendlyCollectionDate } from "../shared/compliancePresentation";
import { useAppTheme } from "../appearance/useTheme";
export function CollectionDatePicker({
  value,
  onChange,
}: {
  value: string;
  onChange: (date: string) => void;
}) {
  const { theme } = useAppTheme();
  return (
    <View style={{ gap: 8 }}>
      <Text style={{ color: theme.residentColors.ink }}>{friendlyCollectionDate(value)}</Text>
      <input
        aria-label="Different Collection Date"
        type="date"
        min={barangayToday()}
        value={value}
        style={{
          minHeight: 48,
          borderRadius: 18,
          padding: 12,
          color: theme.residentColors.ink,
          background: theme.residentColors.surface,
          border: `1px solid ${theme.residentColors.border}`,
          colorScheme: theme.isDark ? "dark" : "light",
          maxWidth: "100%",
        }}
        onChange={(event) => {
          try {
            const next = validateCollectionDate(event.target.value);
            onChange(next);
          } catch {
            /* Invalid browser selections do not change the valid draft. */
          }
        }}
      />
    </View>
  );
}
