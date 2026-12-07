import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { useState, useSyncExternalStore } from "react";
import { Alert, Modal, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../auth/AuthProvider";
import { discardSavedAction } from "../offline/actions";
import {
  actionIsSyncing,
  offlineRevision,
  pendingActions,
  retryActions,
  subscribeOffline,
} from "../offline/store";
import { PrimaryButton } from "./EcoUi";

export function OfflineStatus({ compact = false }: { compact?: boolean }) {
  const { styles } = useThemedStyles(createStyles);

  const { user, offline, refreshing, refreshRole } = useAuth();
  useSyncExternalStore(subscribeOffline, offlineRevision, offlineRevision);
  const [open, setOpen] = useState(false);
  const actions = user ? pendingActions(user.id) : [];
  const labels = {
    report: "Dumping report",
    compliance: "Compliance form",
    review: "Compliance decision",
    collection: "Completed collection",
  };
  async function sync() {
    if (user) retryActions(user.id);
    await refreshRole();
  }
  if (compact ? !open && !actions.length : !offline && !actions.length && !open) return null;
  return (
    <View style={compact ? styles.compact : styles.banner}>
      {compact ? (
        <Pressable accessibilityRole="button" onPress={() => setOpen(true)} style={styles.link}>
          <Text style={styles.title}>Saved actions</Text>
        </Pressable>
      ) : (
        <>
          <Text style={styles.title}>{offline ? "Offline" : "Saved actions"}</Text>
          {(actions.length > 0 || !offline) && (
            <Text style={styles.text}>
              {actions.length ? `${actions.length} action(s) awaiting sync. ` : ""}
              {!offline ? "The barangay receives updates after syncing." : ""}
            </Text>
          )}
          <View style={styles.row}>
            <Pressable
              accessibilityRole="button"
              disabled={refreshing}
              onPress={() => void sync()}
              style={styles.link}
            >
              <Text style={styles.title}>
                {refreshing ? "Checking connection…" : "Connect / sync"}
              </Text>
            </Pressable>
            {!!actions.length && (
              <Pressable
                accessibilityRole="button"
                onPress={() => setOpen(true)}
                style={styles.link}
              >
                <Text style={styles.title}>Saved actions</Text>
              </Pressable>
            )}
          </View>
        </>
      )}
      <Modal visible={open} animationType="slide" onRequestClose={() => setOpen(false)}>
        <SafeAreaView style={styles.modal}>
          <ScrollView contentContainerStyle={styles.list}>
            <Text style={styles.heading}>Saved actions</Text>
            <Text style={styles.text}>
              Keep the app open after reconnecting to sync. Failed actions stay here for review.
              Maps, account changes and new sign-ins need internet.
            </Text>
            {!actions.length && <Text style={styles.text}>All saved actions have synced.</Text>}
            {actions.map((action) => (
              <View key={action.id} style={styles.card}>
                <Text style={styles.title}>{labels[action.operation.kind]}</Text>
                <Text style={styles.text}>
                  {action.operation.kind === "report"
                    ? action.operation.input.location
                    : action.operation.kind === "compliance"
                      ? `${action.operation.input.date} · ${action.operation.input.address}`
                      : action.operation.kind === "review"
                        ? `${action.operation.decision} · ${action.operation.label || "Household declaration"}`
                        : action.operation.label || "Assigned collection"}
                </Text>
                <Text style={styles.text}>{new Date(action.createdAt).toLocaleString()}</Text>
                <Text style={styles.text}>
                  {actionIsSyncing(action.id)
                    ? "Syncing…"
                    : action.status === "failed"
                      ? action.error
                      : "Pending — not yet confirmed by the server"}
                </Text>
                <Pressable
                  accessibilityRole="button"
                  disabled={refreshing || actionIsSyncing(action.id)}
                  style={styles.link}
                  onPress={() => {
                    Alert.alert(
                      "Remove saved action?",
                      "This permanently removes the saved action and its local photo. An update already received by the server remains there.",
                      [
                        { text: "Cancel", style: "cancel" },
                        {
                          text: "Remove",
                          style: "destructive",
                          onPress: () => discardSavedAction(action.userId, action.id),
                        },
                      ],
                    );
                  }}
                >
                  <Text style={styles.title}>Remove</Text>
                </Pressable>
              </View>
            ))}
            <PrimaryButton
              label={refreshing ? "Checking connection…" : "Retry / sync"}
              disabled={refreshing}
              onPress={sync}
            />
            <PrimaryButton label="Close" secondary onPress={() => setOpen(false)} />
          </ScrollView>
        </SafeAreaView>
      </Modal>
    </View>
  );
}
function createStyles(theme: AppTheme) {
  const { literal } = theme;
  return StyleSheet.create({
    banner: {
      paddingHorizontal: 14,
      paddingVertical: 8,
      marginHorizontal: 12,
      borderRadius: 14,
      backgroundColor: literal("#164523", "surface"),
    },
    compact: {
      paddingHorizontal: 14,
      marginHorizontal: 12,
      borderRadius: 14,
      backgroundColor: literal("#164523", "surface"),
    },
    title: { color: literal("#b9ed7b", "text"), fontSize: 13, fontWeight: "700" },
    text: { color: literal("#fff", "text"), fontSize: 12, lineHeight: 18 },
    row: { flexDirection: "row", flexWrap: "wrap", gap: 12 },
    link: { paddingVertical: 8, minHeight: 40, justifyContent: "center" },
    modal: { flex: 1, backgroundColor: literal("#164523", "surface") },
    list: { padding: 20, gap: 14 },
    heading: { color: literal("#fff", "text"), fontSize: 24, fontWeight: "800" },
    card: {
      borderWidth: 1,
      borderColor: literal("#8ac86a", "border"),
      padding: 14,
      borderRadius: 14,
    },
  });
}
