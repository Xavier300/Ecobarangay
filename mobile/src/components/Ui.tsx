import { useAppTheme } from "../appearance/useTheme";
import type { ReactNode } from "react";
import { Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { ForestBackground } from "./ForestBackground";

export function Page({ children }: { children: ReactNode }) {
  return (
    <ForestBackground>
      <SafeAreaView style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, padding: 22 }}>{children}</ScrollView>
      </SafeAreaView>
    </ForestBackground>
  );
}
export function ActionButton({
  label,
  onPress,
  disabled,
  secondary = false,
}: {
  label: string;
  onPress: () => void | Promise<void>;
  disabled?: boolean;
  secondary?: boolean;
}) {
  const {
    theme: { colors },
  } = useAppTheme();

  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        minHeight: 48,
        alignItems: "center",
        justifyContent: "center",
        borderRadius: 12,
        backgroundColor: secondary ? colors.surfaceStrong : colors.lime,
        borderWidth: 1,
        borderColor: colors.border,
        opacity: disabled ? 0.55 : 1,
      }}
    >
      <Text style={{ color: secondary ? colors.limeSoft : "#14301a", fontWeight: "900" }}>
        {label}
      </Text>
    </Pressable>
  );
}
export function Card({ title, body }: { title: string; body: string }) {
  const {
    theme: { colors },
  } = useAppTheme();

  return (
    <View
      style={{
        backgroundColor: colors.surface,
        borderColor: colors.border,
        borderWidth: 1,
        borderRadius: 16,
        padding: 18,
        gap: 7,
      }}
    >
      <Text style={{ color: colors.ink, fontSize: 17, fontWeight: "800" }}>{title}</Text>
      <Text style={{ color: colors.muted, lineHeight: 21 }}>{body}</Text>
    </View>
  );
}
