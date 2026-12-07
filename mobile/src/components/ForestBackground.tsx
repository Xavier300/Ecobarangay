import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";

export function ForestBackground({
  children,
}: {
  children: ReactNode;
  variant?: "forest" | "auth" | "splash";
}) {
  const { styles } = useThemedStyles(createStyles);

  return <View style={styles.background}>{children}</View>;
}

function createStyles(theme: AppTheme) {
  const { appBackground } = theme;
  return StyleSheet.create({
    background: { flex: 1, overflow: "hidden", backgroundColor: appBackground },
  });
}
