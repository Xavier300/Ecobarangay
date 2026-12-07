import { Pressable, Text, View } from "react-native";
import { useAppTheme } from "../appearance/useTheme";
export function ThemePicker({ compact = false }: { compact?: boolean }) {
  const { theme, setMode, error } = useAppTheme();
  return (
    <View
      style={{
        padding: compact ? 0 : 16,
        gap: 10,
        borderRadius: 20,
        backgroundColor: compact ? "transparent" : theme.colors.surface,
        borderColor: theme.colors.border,
        borderWidth: compact ? 0 : 1,
        marginBottom: compact ? 0 : 14,
      }}
    >
      {!compact && (
        <Text style={{ color: theme.colors.ink, fontSize: 15, fontWeight: "800" }}>Appearance</Text>
      )}
      <Text style={{ color: theme.colors.muted, fontSize: 12 }}>
        Choose the look for this phone. Works offline.
      </Text>
      <View style={{ flexDirection: "row", gap: 10 }}>
        {(["light", "dark"] as const).map((mode) => (
          <Pressable
            key={mode}
            accessibilityRole="radio"
            accessibilityLabel={`${mode === "light" ? "Light" : "Dark"} mode`}
            accessibilityState={{ checked: theme.mode === mode }}
            aria-checked={theme.mode === mode}
            onPress={() => setMode(mode)}
            style={{
              flex: 1,
              minHeight: 48,
              alignItems: "center",
              justifyContent: "center",
              borderRadius: 14,
              borderWidth: 1,
              borderColor: theme.mode === mode ? theme.colors.limeSoft : theme.colors.border,
              backgroundColor:
                theme.mode === mode ? theme.residentColors.greenSoft : theme.colors.surfaceSoft,
            }}
          >
            <Text
              style={{
                color: theme.mode === mode ? theme.colors.limeSoft : theme.colors.ink,
                fontWeight: "700",
              }}
            >
              {mode === "light" ? "Light" : "Dark"}
            </Text>
          </Pressable>
        ))}
      </View>
      {!!error && <Text style={{ color: theme.colors.danger }}>{error}</Text>}
    </View>
  );
}
