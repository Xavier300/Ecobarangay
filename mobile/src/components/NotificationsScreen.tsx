import { useMemo, useState } from "react";
import { Alert, Pressable, SectionList, ScrollView, StyleSheet, Text, View } from "react-native";
import { ChoiceChip, EmptyState, ScreenHeading } from "./EcoUi";
import { GlassHighlight } from "./ResidentGlass";
import { ProfileIcon, type ProfileIconName } from "./ProfileIcon";
import { ProfileSheet } from "./ProfileSheet";
import {
  exactNoticeTime,
  groupNotices,
  relativeNoticeTime,
  type Notice,
} from "../shared/notifications";
import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";

type Filter = "All" | "Unread" | "Collections" | "Reports" | "Forms" | "Announcements";
const types: Partial<Record<Filter, Notice["type"]>> = {
  Collections: "collection",
  Reports: "report",
  Forms: "form",
  Announcements: "announcement",
};
export function NotificationsScreen({
  notices,
  readIds,
  onReadAll,
  onRead,
  onRemove,
  onRestore,
  dismissedCount = 0,
  onOpen,
  onBack,
  onRefresh,
  refreshing = false,
  appearance = "dark",
  role = "resident",
  offline = false,
  error = "",
  opening = false,
  pushMessage = "",
}: {
  notices: Notice[];
  readIds: Set<string>;
  onReadAll: () => void;
  onRead: (id: string) => void;
  onRemove: (id: string) => boolean | void;
  onRestore?: (ids?: string[]) => boolean | void;
  dismissedCount?: number;
  onOpen?: (notice: Notice) => Promise<boolean> | boolean;
  onBack: () => void;
  onRefresh?: () => Promise<void>;
  refreshing?: boolean;
  appearance?: "dark" | "light";
  role?: "resident" | "collector";
  offline?: boolean;
  error?: string;
  opening?: boolean;
  pushMessage?: string;
}) {
  const { styles, residentColors } = useThemedStyles(createStyles);
  const [filter, setFilter] = useState<Filter>("All");
  const [undo, setUndo] = useState<string | null>(null);
  const [details, setDetails] = useState<Notice | null>(null);
  const unread = notices.filter((item) => !readIds.has(item.id)).length;
  const filtered = useMemo(
    () =>
      notices.filter(
        (item) =>
          filter === "All" ||
          (filter === "Unread" ? !readIds.has(item.id) : item.type === types[filter]),
      ),
    [notices, readIds, filter],
  );
  const sections = useMemo(() => groupNotices(filtered), [filtered]);
  function dismiss(item: Notice) {
    const apply = () => {
      if (onRemove(item.id) !== false) setUndo(item.id);
    };
    if (item.priority === "urgent")
      Alert.alert(
        "Dismiss urgent alert?",
        "This only hides the alert on this phone. The operational record remains available.",
        [
          { text: "Cancel", style: "cancel" },
          { text: "Dismiss", style: "destructive", onPress: apply },
        ],
      );
    else apply();
  }
  async function open(item: Notice) {
    if (opening || !onOpen) return;
    if (await onOpen(item)) onRead(item.id);
  }
  const filters: Filter[] =
    role === "resident"
      ? ["All", "Unread", "Collections", "Reports", "Forms", "Announcements"]
      : ["All", "Unread", "Collections", "Forms", "Announcements"];
  return (
    <View style={styles.page}>
      <ScreenHeading title="Alerts" onBack={onBack} appearance={appearance} backTargetSize={48} />
      <View style={styles.toolbar}>
        <Text style={styles.unreadCount} accessibilityLiveRegion="polite">
          {unread ? `${unread} unread` : "All caught up"}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Mark all read"
          disabled={!unread}
          accessibilityState={{ disabled: !unread }}
          onPress={onReadAll}
          style={[styles.action, !unread && styles.disabled]}
        >
          <Text style={styles.actionText}>Mark all read</Text>
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        style={styles.filters}
        contentContainerStyle={styles.filterContent}
      >
        {filters.map((label) => (
          <ChoiceChip
            key={label}
            label={label}
            selected={label === filter}
            minTouchHeight={48}
            onPress={() => setFilter(label)}
            appearance="light"
          />
        ))}
      </ScrollView>
      <View style={styles.messages}>
        {offline && (
          <Text style={styles.note}>
            Offline: showing alerts from data saved on this phone. Connect to refresh.
          </Text>
        )}
        {!!error && (
          <Text style={styles.error} accessibilityRole="alert">
            {error}
          </Text>
        )}
        {!!pushMessage && <Text style={styles.note}>{pushMessage}</Text>}
        {opening && (
          <Text style={styles.note} accessibilityLiveRegion="polite">
            Opening item…
          </Text>
        )}
        {undo && onRestore && (
          <View style={styles.undo}>
            <Text style={styles.note}>Alert dismissed on this phone.</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => {
                if (onRestore([undo]) !== false) setUndo(null);
              }}
              style={styles.action}
            >
              <Text style={styles.actionText}>Undo</Text>
            </Pressable>
          </View>
        )}
        {dismissedCount > 0 && onRestore && (
          <Pressable
            accessibilityRole="button"
            onPress={() => {
              if (onRestore() !== false) setUndo(null);
            }}
            style={styles.action}
          >
            <Text style={styles.actionText}>Restore dismissed alerts ({dismissedCount})</Text>
          </Pressable>
        )}
      </View>
      <SectionList
        sections={sections}
        keyExtractor={(item) => item.id}
        extraData={readIds}
        initialNumToRender={10}
        maxToRenderPerBatch={8}
        windowSize={7}
        stickySectionHeadersEnabled={false}
        contentContainerStyle={styles.content}
        refreshing={refreshing}
        onRefresh={onRefresh ? () => void onRefresh() : undefined}
        renderSectionHeader={({ section }) => (
          <Text style={styles.group} accessibilityRole="header">
            {section.title}
          </Text>
        )}
        ListEmptyComponent={
          <EmptyState
            appearance={appearance}
            text={
              filter === "Unread"
                ? "All caught up. No unread alerts."
                : filter !== "All"
                  ? `No alerts in ${filter.toLowerCase()}.`
                  : "No alerts yet. Updates from available barangay records will appear here."
            }
          />
        }
        renderItem={({ item }) => {
          const read = readIds.has(item.id);
          const icon: ProfileIconName =
            item.type === "announcement"
              ? "notifications"
              : item.type === "collection"
                ? "schedule"
                : item.type === "form"
                  ? "forms"
                  : "history";
          return (
            <View
              style={[
                styles.row,
                read && styles.readRow,
                item.priority === "urgent" && styles.urgent,
              ]}
            >
              <GlassHighlight radius={26} />
              <Pressable
                accessibilityRole={onOpen ? "button" : "text"}
                accessibilityLabel={`${read ? "Read" : "Unread"}. ${item.priority}. ${item.title}. ${item.body}. ${exactNoticeTime(item.at)}. ${onOpen ? item.actionLabel : ""}`}
                disabled={opening || !onOpen}
                onPress={() => void open(item)}
                style={({ pressed }) => [styles.main, pressed && styles.pressed]}
              >
                <ProfileIcon name={icon} color={residentColors.green} />
                <View style={styles.body}>
                  <View style={styles.top}>
                    <Text style={styles.priority}>{item.priority.toUpperCase()}</Text>
                    {!read && <View style={styles.dot} />}
                  </View>
                  <Text style={styles.title}>{item.title}</Text>
                  <Text style={styles.preview} numberOfLines={3}>
                    {item.body}
                  </Text>
                  <Text style={styles.date} accessibilityLabel={exactNoticeTime(item.at)}>
                    {relativeNoticeTime(item.at)}
                  </Text>
                  {onOpen && <Text style={styles.openText}>{item.actionLabel} →</Text>}
                </View>
              </Pressable>
              <View style={styles.actions}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Details: ${item.title}`}
                  onPress={() => setDetails(item)}
                  style={styles.action}
                >
                  <Text style={styles.actionText}>Details</Text>
                </Pressable>
                {!read && (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Mark as read: ${item.title}`}
                    onPress={() => onRead(item.id)}
                    style={styles.action}
                  >
                    <Text style={styles.actionText}>Mark as read</Text>
                  </Pressable>
                )}
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`Dismiss alert: ${item.title}`}
                  onPress={() => dismiss(item)}
                  style={styles.action}
                >
                  <Text style={styles.dismissText}>Dismiss</Text>
                </Pressable>
              </View>
            </View>
          );
        }}
      />
      {details && (
        <ProfileSheet title={details.title} onClose={() => setDetails(null)}>
          <Text style={styles.priority}>{details.priority.toUpperCase()}</Text>
          <Text style={styles.preview}>{details.body}</Text>
          {details.details.map((field, index) => (
            <Text style={styles.preview} key={`${field.label}-${index}`}>
              {field.label}: {field.value}
            </Text>
          ))}
          <Text style={styles.date}>{exactNoticeTime(details.at)}</Text>
          {onOpen && (
            <Pressable
              accessibilityRole="button"
              disabled={opening}
              onPress={async () => {
                if (await onOpen(details)) {
                  onRead(details.id);
                  setDetails(null);
                }
              }}
              style={styles.action}
            >
              <Text style={styles.actionText}>{details.actionLabel}</Text>
            </Pressable>
          )}
        </ProfileSheet>
      )}
    </View>
  );
}
function createStyles({ residentColors, residentGlass }: AppTheme) {
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: "transparent" },
    toolbar: {
      paddingHorizontal: 16,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    unreadCount: { flex: 1, color: residentColors.ink, fontSize: 13, fontWeight: "700" },
    filters: { flexGrow: 0, flexShrink: 0, marginVertical: 8 },
    filterContent: { paddingHorizontal: 16 },
    messages: { paddingHorizontal: 16 },
    note: { color: residentColors.muted, fontSize: 12, lineHeight: 19 },
    error: { color: residentColors.danger, fontSize: 12, lineHeight: 19 },
    content: { paddingHorizontal: 16, paddingBottom: 32 },
    group: {
      color: residentColors.muted,
      fontSize: 12,
      fontWeight: "800",
      paddingTop: 12,
      paddingBottom: 10,
    },
    row: { ...residentGlass, borderRadius: 26, marginBottom: 12 },
    readRow: { backgroundColor: residentColors.surfaceSoft },
    urgent: { borderColor: residentColors.warning },
    main: { padding: 16, flexDirection: "row", gap: 12, minHeight: 56 },
    body: { flex: 1, minWidth: 0, gap: 6 },
    top: { flexDirection: "row", alignItems: "center", gap: 10 },
    priority: { color: residentColors.green, fontSize: 10, fontWeight: "800", letterSpacing: 0.7 },
    dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: residentColors.green },
    title: { color: residentColors.ink, fontSize: 14, fontWeight: "800" },
    preview: { color: residentColors.ink, fontSize: 12, lineHeight: 20 },
    date: { color: residentColors.muted, fontSize: 11, lineHeight: 18 },
    openText: { color: residentColors.green, fontSize: 12, fontWeight: "700" },
    actions: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "flex-end",
      paddingHorizontal: 12,
      paddingBottom: 10,
      gap: 4,
    },
    action: {
      minHeight: 48,
      paddingHorizontal: 10,
      paddingVertical: 10,
      justifyContent: "center",
      borderRadius: 24,
    },
    actionText: { color: residentColors.green, fontSize: 12, fontWeight: "700" },
    dismissText: { color: residentColors.danger, fontSize: 12, fontWeight: "700" },
    pressed: { opacity: 0.8 },
    disabled: { opacity: 0.5 },
    undo: {
      flexDirection: "row",
      flexWrap: "wrap",
      alignItems: "center",
      justifyContent: "space-between",
    },
  });
}
