import { useScheduleClock } from "../../shared/useScheduleClock";
import { useThemedStyles } from "../../appearance/useTheme";
import type { AppTheme } from "../../theme";
import { ProfileAvatar } from "../../components/ProfileAvatar";
import { OfflineStatus } from "../../components/OfflineStatus";
import { loadSavedData } from "../../offline/actions";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { StatusBar } from "expo-status-bar";
import {
  AccessibilityInfo,
  Animated,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../../auth/AuthProvider";
import { AnnouncementCard } from "../../components/AnnouncementCard";
import { BrandLogo } from "../../components/BrandLogo";
import { CompleteResidentProfile } from "../../components/CompleteResidentProfile";
import { EmptyState, ErrorState, SectionTitle } from "../../components/EcoUi";
import { NotificationsScreen } from "../../components/NotificationsScreen";
import { NoticeRecordModal } from "../../components/NoticeRecordModal";
import { useNoticeNavigation } from "../../shared/useNoticeNavigation";
import { GlassHighlight, ResidentBackdrop } from "../../components/ResidentGlass";
import { AwarenessScreen } from "../../resident/AwarenessScreen";
import { ZoneLabel } from "../../components/ZoneLabel";
import { ComplianceScreen } from "../../resident/ComplianceScreen";
import { ProfileScreen } from "../../resident/ProfileScreen";
import { ReportScreen } from "../../resident/ReportScreen";
import { ReportHistoryScreen } from "../../resident/ReportHistoryScreen";
import { ScheduleScreen } from "../../resident/ScheduleScreen";
import {
  announcementVisibleToResident,
  loadResidentData,
  nextCollectionDates,
  type ResidentData,
} from "../../services/resident";
import { residentNotices } from "../../shared/notifications";
import { useNoticePreferences } from "../../shared/useNoticePreferences";
import { useSupabaseSync, type WatchedTable } from "../../shared/useSupabaseSync";
import { displayTime } from "../../shared/schedule";
import { schedulesForResidentZone } from "../../shared/zones";
import { usePushNoticeNavigation } from "../../notifications/usePushNoticeNavigation";
import { usePushMessage } from "../../notifications/pushState";

type Screen =
  | "home"
  | "schedule"
  | "report"
  | "history"
  | "compliance"
  | "approved"
  | "awareness"
  | "notifications"
  | "profile";
const actions: { icon: string; title: string; screen: Screen }[] = [
  {
    icon: "🚨",
    title: "Report issue",
    screen: "report",
  },
  {
    icon: "📅",
    title: "Schedule",
    screen: "schedule",
  },
  {
    icon: "📋",
    title: "Compliance",
    screen: "compliance",
  },
  {
    icon: "🌱",
    title: "Eco Tips and Awareness",
    screen: "awareness",
  },
];
const empty: ResidentData = {
  schedules: [],
  reports: [],
  forms: [],
  announcements: [],
  formWeights: {},
};

function greetingFor(date = new Date()) {
  const hour = date.getHours();
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

function wasteTags(value: string) {
  return value
    .split(/[,/]/)
    .map((item) => item.trim())
    .filter(Boolean);
}

export default function ResidentHome() {
  const { styles, colors, isDark } = useThemedStyles(createStyles);

  const { user, profile, offline, syncRevision } = useAuth();
  const now = useScheduleClock();
  const [screen, setScreen] = useState<Screen>("home");
  const [data, setData] = useState<ResidentData>(empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const requestId = useRef(0);
  const entrance = useRef(new Animated.Value(1)).current;
  const [reduceMotion, setReduceMotion] = useState(true);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) setReduceMotion(enabled);
      })
      .catch(() => {});
    const listener = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => {
      active = false;
      listener.remove();
    };
  }, []);
  useEffect(() => {
    if (reduceMotion) {
      entrance.setValue(1);
      return;
    }
    entrance.setValue(0.85);
    const animation = Animated.timing(entrance, {
      toValue: 1,
      duration: 180,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [screen, reduceMotion, entrance]);
  const userId = user?.id || "";
  const { readIds, removedIds, markRead, removeNotice, restoreNotices } =
    useNoticePreferences(userId);
  const zone = profile?.zone || "";
  const load = useCallback(async () => {
    if (!userId || !zone) return;
    const current = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const latest = await loadSavedData(userId, async () => {
        const online = await loadResidentData(userId);
        return {
          ...online,
          announcements: online.announcements.filter((item) =>
            announcementVisibleToResident(item, zone),
          ),
        };
      });
      if (current === requestId.current) {
        setData({
          ...latest,
          announcements: latest.announcements.filter((item) =>
            announcementVisibleToResident(item, zone),
          ),
        });
      }
    } catch (cause) {
      if (current === requestId.current)
        setError(cause instanceof Error ? cause.message : "Could not load your information.");
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, [userId, zone]);
  useEffect(() => {
    void load();
  }, [load, offline, syncRevision]);
  const watched: WatchedTable[] = [
    { table: "announcements" },
    { table: "schedules" },
    { table: "reports" },
    { table: "report_status_history" },
    { table: "compliance_forms" },
    { table: "waste_entries" },
  ];
  useSupabaseSync(!offline && userId && zone ? `resident:${userId}:${zone}` : "", watched, load);
  const ownSchedules = useMemo(
    () => schedulesForResidentZone(data.schedules, zone),
    [data.schedules, zone],
  );
  const noticeNavigation = useNoticeNavigation({ ...data, schedules: ownSchedules });
  const notices = useMemo(
    () =>
      residentNotices({ ...data, schedules: ownSchedules }, now).filter(
        (item) => !removedIds.has(item.id),
      ),
    [data, ownSchedules, removedIds, now],
  );
  usePushNoticeNavigation(
    noticeNavigation.open,
    () => setScreen("notifications"),
    notices,
    markRead,
  );
  const pushMessage = usePushMessage();
  const unread = notices.filter((item) => !readIds.has(item.id)).length;
  const next = nextCollectionDates(ownSchedules, now, 45, now)[0];
  const goHome = () => setScreen("home");
  const activeTab = screen === "history" || screen === "approved" ? "profile" : screen;
  if (!profile?.zone || !profile?.phone) return <CompleteResidentProfile />;
  return (
    <ResidentBackdrop>
      <SafeAreaView style={styles.page}>
        <StatusBar style={isDark ? "light" : "dark"} />
        {screen === "profile" && <OfflineStatus compact />}
        <Animated.View style={[styles.screenBody, { opacity: entrance }]}>
          {screen === "home" ? (
            <ScrollView
              contentContainerStyle={styles.scroll}
              refreshControl={
                <RefreshControl
                  refreshing={loading}
                  onRefresh={() => void load()}
                  colors={[colors.green]}
                />
              }
            >
              <View style={styles.hero}>
                <View style={styles.brandIdentity}>
                  <View style={styles.logoMark}>
                    <BrandLogo size={54} />
                  </View>
                  <Text style={styles.brandName}>EcoBarangay</Text>
                </View>
                <View style={styles.brandRow}>
                  <View style={styles.greetingBody}>
                    <Text style={styles.salutation}>{greetingFor()}</Text>
                    <Text style={styles.greeting}>{profile.full_name?.trim() || "Resident"}</Text>
                  </View>
                  <View style={styles.headerActions}>
                    <Pressable
                      onPress={() => setScreen("profile")}
                      accessibilityRole="button"
                      accessibilityLabel="Open profile"
                      style={styles.avatar}
                    >
                      <ProfileAvatar name={profile.full_name} path={profile.avatar_url} size={48} />
                    </Pressable>
                    <Pressable
                      onPress={() => setScreen("notifications")}
                      style={styles.bell}
                      accessibilityLabel={`${unread} unread notifications`}
                      accessibilityRole="button"
                    >
                      <GlassHighlight radius={12} dark />
                      <Text style={styles.bellText}>🔔</Text>
                      {!!unread && (
                        <Text style={styles.unreadBadge}>{unread > 9 ? "9+" : unread}</Text>
                      )}
                    </Pressable>
                  </View>
                </View>
                <LinearGradient
                  colors={
                    isDark ? ["#286443", "#174d32", "#103d29"] : ["#ffffff", "#edf7ed", "#dcefd6"]
                  }
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={styles.nextCard}
                >
                  <GlassHighlight radius={17} dark />
                  <Text style={styles.nextLabel}>▣ NEXT COLLECTION</Text>
                  <Text style={styles.nextDate}>
                    {loading
                      ? "Loading schedule..."
                      : next
                        ? new Date(`${next.date}T12:00:00`).toLocaleDateString("en-PH", {
                            weekday: "long",
                            month: "long",
                            day: "numeric",
                            year: "numeric",
                          })
                        : "No collection scheduled"}
                  </Text>
                  <Text style={styles.nextTime}>
                    {next ? `⏰  ${displayTime(next.schedule)}` : "Check the schedule for updates"}
                  </Text>
                  <ZoneLabel zone={next?.schedule.zone || zone} notes={next?.schedule.notes} />
                  {!!next && (
                    <View style={styles.wasteTags}>
                      {wasteTags(next.schedule.waste_type).map((waste) => (
                        <Text key={waste} style={styles.wasteTag}>
                          {waste.toLowerCase().startsWith("recyc") ? "♻️" : "🗑️"} {waste}
                        </Text>
                      ))}
                    </View>
                  )}
                </LinearGradient>
              </View>
              {!!error && (
                <View style={styles.errorCard}>
                  <ErrorState text={error} onRetry={() => void load()} />
                </View>
              )}
              <View style={styles.content}>
                <View style={styles.residentOverview}>
                  <View style={styles.grid}>
                    {actions.map((item) => (
                      <Pressable
                        key={item.title}
                        onPress={() => setScreen(item.screen)}
                        accessibilityRole="button"
                        accessibilityLabel={item.title}
                        style={({ pressed }) => [styles.tile, pressed && styles.pressed]}
                      >
                        <GlassHighlight radius={999} />
                        <View style={styles.tileIcon}>
                          <Text style={styles.tileEmoji}>{item.icon}</Text>
                        </View>
                        <Text style={styles.tileTitle}>{item.title}</Text>
                      </Pressable>
                    ))}
                  </View>
                  <Pressable
                    onPress={() => setScreen("compliance")}
                    accessibilityRole="button"
                    style={({ pressed }) => [styles.complianceSummary, pressed && styles.pressed]}
                  >
                    <View style={styles.complianceIcon}>
                      <Text style={styles.tileEmoji}>✓</Text>
                    </View>
                    <View style={styles.summaryBody}>
                      <Text style={styles.reportTitle}>Self-compliance</Text>
                      <Text style={styles.tileSub}>
                        {loading
                          ? "Loading your forms..."
                          : `${data.forms.filter((form) => form.status === "Verified").length} approved · ${data.forms.length} submitted`}
                      </Text>
                    </View>
                    <Text style={styles.refresh}>View →</Text>
                  </Pressable>
                </View>
                <View style={styles.announcementsSection}>
                  <View style={styles.sectionRow}>
                    <SectionTitle appearance="light">Barangay Announcements</SectionTitle>
                    <Pressable onPress={() => setScreen("notifications")}>
                      <Text style={styles.announcementLink}>See all</Text>
                    </Pressable>
                  </View>
                  {data.announcements.length ? (
                    data.announcements
                      .slice(0, 2)
                      .map((item) => (
                        <AnnouncementCard key={item.id} announcement={item} appearance="light" />
                      ))
                  ) : (
                    <EmptyState text="No published announcements yet." appearance="light" />
                  )}
                </View>
              </View>
            </ScrollView>
          ) : screen === "schedule" ? (
            <ScheduleScreen
              schedules={data.schedules}
              zone={zone}
              onBack={goHome}
              onRefresh={load}
              refreshing={loading}
            />
          ) : screen === "report" ? (
            <ReportScreen
              userId={userId}
              onBack={goHome}
              onSubmitted={load}
              onRefresh={load}
              refreshing={loading}
            />
          ) : screen === "history" ? (
            <ReportHistoryScreen
              reports={data.reports}
              onBack={() => setScreen("profile")}
              onRefresh={load}
              refreshing={loading}
              error={error}
            />
          ) : screen === "compliance" || screen === "approved" ? (
            <ComplianceScreen
              userId={userId}
              schedules={ownSchedules}
              forms={
                screen === "approved"
                  ? data.forms.filter((form) => form.status === "Verified")
                  : data.forms
              }
              historyOnly={screen === "approved"}
              weights={data.formWeights}
              household={data.household}
              profilePurok={data.profilePurok}
              onSchedule={() => setScreen("schedule")}
              onReport={() => setScreen("report")}
              onBack={screen === "approved" ? () => setScreen("profile") : goHome}
              onSubmitted={load}
              onRefresh={load}
              refreshing={loading}
            />
          ) : screen === "awareness" ? (
            <AwarenessScreen
              onBack={goHome}
              onSchedule={() => setScreen("schedule")}
              onCompliance={() => setScreen("compliance")}
              onReport={() => setScreen("report")}
            />
          ) : screen === "notifications" ? (
            <NotificationsScreen
              notices={notices}
              readIds={readIds}
              role="resident"
              pushMessage={pushMessage}
              offline={offline}
              error={noticeNavigation.error || error}
              opening={noticeNavigation.opening}
              dismissedCount={removedIds.size}
              onRestore={restoreNotices}
              onOpen={(notice) => noticeNavigation.open(notice.destination)}
              onRefresh={load}
              refreshing={loading}
              onBack={goHome}
              onReadAll={() => {
                markRead(notices.map((item) => item.id));
              }}
              onRead={(id) => markRead([id])}
              onRemove={removeNotice}
              appearance="light"
            />
          ) : (
            <ProfileScreen
              onBack={goHome}
              reportCount={data.reports.length}
              formCount={data.forms.length}
              approvedFormCount={data.forms.filter((form) => form.status === "Verified").length}
              onNotifications={() => setScreen("notifications")}
              onCompliance={() => setScreen("compliance")}
              onReports={() => setScreen("history")}
              onApproved={() => setScreen("approved")}
            />
          )}
        </Animated.View>
        <View style={styles.tabBar}>
          <GlassHighlight radius={24} />
          {[
            ["🏠", "Home", "home"],
            ["📅", "Schedule", "schedule"],
            ["🚨", "Report", "report"],
            ["🔔", "Alerts", "notifications"],
            ["👤", "Profile", "profile"],
          ].map(([icon, label, target]) => (
            <Pressable
              key={target}
              accessibilityLabel={label}
              accessibilityRole="tab"
              aria-selected={activeTab === target}
              accessibilityState={{
                selected: activeTab === target,
              }}
              onPress={() => setScreen(target as Screen)}
              style={({ pressed }) => [
                styles.tab,
                activeTab === target && styles.activeTab,
                pressed && styles.pressed,
              ]}
            >
              {activeTab === target && <GlassHighlight radius={12} />}
              {activeTab === target && <View style={styles.activeIndicator} />}
              <Text
                style={styles.tabIcon}
                accessibilityElementsHidden
                importantForAccessibility="no"
              >
                {icon}
              </Text>
              <Text style={[styles.tabLabel, activeTab === target && styles.activeText]}>
                {label}
              </Text>
            </Pressable>
          ))}
        </View>
        {noticeNavigation.record && (
          <NoticeRecordModal
            item={noticeNavigation.record}
            target={noticeNavigation.target}
            onClose={noticeNavigation.close}
            formWeights={data.formWeights}
            onSchedule={() => {
              noticeNavigation.close();
              setScreen("schedule");
            }}
            onReport={() => {
              noticeNavigation.close();
              setScreen("report");
            }}
            onRefresh={async () => {
              await load();
              if (noticeNavigation.target) await noticeNavigation.open(noticeNavigation.target);
            }}
          />
        )}
      </SafeAreaView>
    </ResidentBackdrop>
  );
}

function createStyles(theme: AppTheme) {
  const { residentColors, residentGlass, literal, isDark } = theme;
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: "transparent" },
    screenBody: { flex: 1, width: "100%", maxWidth: 600, alignSelf: "center" },
    scroll: { paddingBottom: 22 },
    hero: {
      backgroundColor: "transparent",
      padding: 20,
      paddingTop: 18,
      paddingBottom: 27,
    },
    brandRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    headerActions: { flexDirection: "row", gap: 10, alignItems: "center" },
    brandIdentity: { flexDirection: "row", alignItems: "center", gap: 9, marginBottom: 16 },
    logoMark: {
      width: 32,
      height: 32,
      overflow: "hidden",
      alignItems: "center",
      justifyContent: "center",
      flexShrink: 0,
    },
    brandName: {
      color: residentColors.ink,
      fontSize: 16,
      fontWeight: "800",
      lineHeight: 32,
      includeFontPadding: false,
      textAlignVertical: "center",
    },
    greetingBody: { flex: 1 },
    avatar: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: "center",
      justifyContent: "center",
    },
    salutation: { color: literal("#e3efe7", "text"), fontSize: 12, fontWeight: "700" },
    greeting: { color: literal("#fff", "text"), fontSize: 23, fontWeight: "900", marginTop: 4 },
    bell: {
      backgroundColor: literal("rgba(255,255,255,0.12)", "surface"),
      borderColor: literal("rgba(255,255,255,0.22)", "border"),
      borderWidth: 1,
      borderRadius: 24,
      width: 43,
      height: 43,
      justifyContent: "center",
      alignItems: "center",
    },
    bellText: { fontSize: 19, color: literal("#fff", "text") },
    unreadBadge: {
      position: "absolute",
      top: -4,
      right: -4,
      minWidth: 18,
      height: 18,
      borderRadius: 9,
      paddingHorizontal: 4,
      backgroundColor: literal("#ef4444", "surface"),
      color: literal("#fff", "text"),
      borderWidth: 1,
      borderColor: literal("#fff", "border"),
      fontSize: 10,
      fontWeight: "900",
      lineHeight: 16,
      textAlign: "center",
      overflow: "hidden",
    },
    nextCard: {
      marginTop: 20,
      backgroundColor: literal("rgba(5,40,24,0.52)", "surface"),
      borderRadius: 28,
      padding: 22,
      borderColor: literal("rgba(185,237,123,0.22)", "border"),
      borderWidth: 1,
      overflow: "hidden",
    },
    nextLabel: {
      color: literal("#d8e8dd", "text"),
      fontSize: 11,
      fontWeight: "900",
      letterSpacing: 0.9,
    },
    nextDate: {
      color: literal("#fff", "text"),
      fontSize: 23,
      fontWeight: "900",
      marginTop: 12,
      lineHeight: 30,
    },
    nextTime: {
      color: isDark ? "#b9f343" : residentColors.green,
      fontSize: 12,
      fontWeight: "900",
      marginTop: 8,
    },
    wasteTags: { flexDirection: "row", flexWrap: "wrap", gap: 8, marginTop: 12 },
    wasteTag: {
      color: literal("#ffffff", "text"),
      borderWidth: 1,
      borderColor: literal("rgba(255,255,255,0.28)", "border"),
      borderRadius: 999,
      paddingHorizontal: 11,
      paddingVertical: 6,
      fontSize: 10,
      fontWeight: "800",
      overflow: "hidden",
    },
    content: { backgroundColor: "transparent" },
    residentOverview: { padding: 20, paddingTop: 0, paddingBottom: 8 },
    announcementsSection: {
      backgroundColor: "transparent",
      paddingHorizontal: 20,
      paddingTop: 20,
      paddingBottom: 12,
    },
    grid: { flexDirection: "row", flexWrap: "wrap", gap: 10, marginBottom: 20 },
    tile: {
      flexBasis: "46%",
      flexGrow: 1,
      minHeight: 58,
      ...residentGlass,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 10,
      flexDirection: "row",
      alignItems: "center",
      gap: 9,
    },
    tileIcon: {
      width: 32,
      height: 32,
      borderRadius: 16,
      backgroundColor: residentColors.greenSoft,
      alignItems: "center",
      justifyContent: "center",
    },
    tileEmoji: { fontSize: 18, color: residentColors.green },
    tileTitle: { color: residentColors.ink, fontSize: 12, fontWeight: "800", flexShrink: 1 },
    tileSub: { color: residentColors.muted, fontSize: 12, marginTop: 5, lineHeight: 18 },
    complianceSummary: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 14,
      marginBottom: 24,
      borderBottomWidth: 1,
      borderBottomColor: residentColors.border,
    },
    complianceIcon: {
      width: 40,
      height: 40,
      borderRadius: 20,
      backgroundColor: residentColors.greenSoft,
      alignItems: "center",
      justifyContent: "center",
    },
    summaryBody: { flex: 1 },
    pressed: { transform: [{ scale: 0.98 }], opacity: 0.88 },
    sectionRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    refresh: { color: residentColors.green, fontWeight: "800", fontSize: 12 },
    announcementLink: { color: residentColors.green, fontWeight: "800", fontSize: 12 },
    reportTitle: { color: residentColors.ink, fontSize: 14, fontWeight: "800" },
    errorCard: { marginHorizontal: 16 },
    tabBar: {
      ...residentGlass,
      flexDirection: "row",
      backgroundColor: literal("rgba(7,35,21,0.94)", "surface"),
      borderRadius: 999,
      width: "94%",
      maxWidth: 460,
      alignSelf: "center",
      marginHorizontal: 10,
      marginBottom: 10,
      paddingHorizontal: 3,
      paddingTop: 6,
      paddingBottom: 5,
    },
    tab: {
      flex: 1,
      minHeight: 57,
      alignItems: "center",
      justifyContent: "center",
      gap: 2,
      borderRadius: 999,
      marginHorizontal: 2,
    },
    activeTab: {
      backgroundColor: literal("rgba(120,211,131,0.16)", "surface"),
    },
    tabIcon: { fontSize: 19, lineHeight: 23 },
    activeIndicator: {
      position: "absolute",
      top: 0,
      height: 3,
      width: 18,
      borderRadius: 2,
      backgroundColor: literal("#9ee82f", "surface"),
    },
    tabLabel: { color: residentColors.muted, fontSize: 10, fontWeight: "700" },
    activeText: { color: residentColors.green },
  });
}
