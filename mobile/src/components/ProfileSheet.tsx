import { useEffect, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { GlassHighlight } from "./ResidentGlass";
import { ProfileIcon } from "./ProfileIcon";

export function ProfileSheet({
  title,
  onClose,
  busy = false,
  children,
}: {
  title: string;
  onClose: () => void;
  busy?: boolean;
  children: ReactNode;
}) {
  const { styles, residentColors } = useThemedStyles(createStyles);
  const insets = useSafeAreaInsets();
  const [reduceMotion, setReduceMotion] = useState(true);
  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((value) => {
        if (active) setReduceMotion(value);
      })
      .catch(() => {});
    const listener = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => {
      active = false;
      listener.remove();
    };
  }, []);
  const close = () => {
    if (!busy) onClose();
  };
  return (
    <Modal
      transparent
      visible
      animationType={reduceMotion ? "none" : "fade"}
      onRequestClose={close}
      statusBarTranslucent
    >
      <KeyboardAvoidingView
        style={[styles.overlay, { paddingTop: insets.top + 16 }]}
        behavior={Platform.OS === "ios" ? "padding" : "height"}
      >
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={close}
          disabled={busy}
          accessibilityLabel={`Dismiss ${title}`}
          accessibilityRole="button"
        />
        <View
          style={[styles.sheet, { paddingBottom: Math.max(insets.bottom, 16) }]}
          accessibilityViewIsModal
          onAccessibilityEscape={close}
        >
          <GlassHighlight radius={32} />
          <View style={styles.header}>
            <Text style={styles.title} accessibilityRole="header">
              {title}
            </Text>
            <Pressable
              onPress={close}
              disabled={busy}
              style={styles.close}
              accessibilityRole="button"
              accessibilityLabel={`Close ${title}`}
              accessibilityState={{ disabled: busy }}
            >
              <ProfileIcon name="close" color={residentColors.ink} />
            </Pressable>
          </View>
          <ScrollView
            contentContainerStyle={styles.body}
            keyboardShouldPersistTaps="handled"
            keyboardDismissMode="on-drag"
          >
            {children}
          </ScrollView>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}
function createStyles({ residentColors, isDark }: AppTheme) {
  return StyleSheet.create({
    overlay: {
      flex: 1,
      backgroundColor: "rgba(0,18,10,0.6)",
      justifyContent: "flex-end",
      alignItems: "center",
    },
    sheet: {
      width: "100%",
      maxWidth: 600,
      maxHeight: "92%",
      backgroundColor: isDark ? "#123e29" : "#f1f8f0",
      borderWidth: 1,
      borderColor: residentColors.border,
      borderTopLeftRadius: 32,
      borderTopRightRadius: 32,
      overflow: "hidden",
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingLeft: 22,
      paddingRight: 10,
      paddingTop: 12,
      paddingBottom: 8,
    },
    title: { flex: 1, color: residentColors.ink, fontSize: 18, fontWeight: "800" },
    close: { minWidth: 48, minHeight: 48, alignItems: "center", justifyContent: "center" },
    body: { paddingHorizontal: 22, paddingBottom: 8, gap: 12 },
  });
}
