import { distinctResidentCollections } from "../../shared/zones";
import { declarationText } from "../../shared/wasteDeclaration";
import { useScheduleClock } from "../../shared/useScheduleClock";
import { collectionPolicyTitle } from "../../shared/collectionPolicy";
import { assignedUpcoming, nextOccurrence, addCalendarDays } from "../../shared/recurrence";
import { useThemedStyles } from "../../appearance/useTheme";
import type { AppTheme } from "../../theme";
import { ProfileAvatar } from "../../components/ProfileAvatar";
import { ProfileAccountSettings } from "../../components/ProfileAccountSettings";
import { ThemePicker } from "../../components/ThemePicker";
import { useCallback, useEffect, useRef, useState } from "react";
import { StatusBar } from "expo-status-bar";
import { SymbolView, type SymbolViewProps } from "expo-symbols";
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../../auth/AuthProvider";
import { BrandLogo } from "../../components/BrandLogo";
import { AnnouncementCard } from "../../components/AnnouncementCard";
import { ZoneLabel } from "../../components/ZoneLabel";
import { zoneColor } from "../../shared/serviceAreas";
import {
  EcoCard,
  EmptyState,
  ErrorState,
  LoadingState,
  PrimaryButton,
  ScreenHeading,
} from "../../components/EcoUi";
import { NotificationsScreen } from "../../components/NotificationsScreen";
import { NoticeRecordModal } from "../../components/NoticeRecordModal";
import { useNoticeNavigation } from "../../shared/useNoticeNavigation";
import { GlassHighlight, ResidentBackdrop } from "../../components/ResidentGlass";
import {
  loadCollectorData,
  type ComplianceDecision,
  type PreparedForm,
} from "../../services/collector";
import type { Announcement } from "../../services/resident";
import { collectorNotices } from "../../shared/notifications";
import { useNoticePreferences } from "../../shared/useNoticePreferences";
import { useSupabaseSync, type WatchedTable } from "../../shared/useSupabaseSync";
import { usePushNoticeNavigation } from "../../notifications/usePushNoticeNavigation";
import { usePushMessage } from "../../notifications/pushState";

import {
  collectionDate,
  dateKey,
  displayDate,
  displayTime,
  isInPeriod,
  type Schedule,
} from "../../shared/schedule";
import { loadSavedData, saveCollectionComplete, saveComplianceReview } from "../../offline/actions";
import { OfflineStatus } from "../../components/OfflineStatus";

type CollectorScreen = "home" | "history" | "notifications" | "profile";
const collectorTabs: {
  screen: CollectorScreen;
  label: string;
  icon: SymbolViewProps["name"];
}[] = [
  { screen: "home", label: "Home", icon: { ios: "house", android: "home", web: "home" } },
  {
    screen: "history",
    label: "Collection",
    icon: { ios: "clock.arrow.circlepath", android: "history", web: "history" },
  },
  {
    screen: "notifications",
    label: "Alerts",
    icon: { ios: "bell", android: "notifications", web: "notifications" },
  },
  {
    screen: "profile",
    label: "Profile",
    icon: { ios: "person.crop.circle", android: "account_circle", web: "account_circle" },
  },
];

export default function CollectorHome() {
  const { styles, colors, residentColors, isDark } = useThemedStyles(createStyles);

  const { user, profile, signOut, offline, syncRevision } = useAuth();
  const [routes, setRoutes] = useState<Schedule[]>([]);
  const [forms, setForms] = useState<PreparedForm[]>([]);
  const [announcements, setAnnouncements] = useState<Announcement[]>([]);
  const [period, setPeriod] = useState<"today" | "week" | "all">("today");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState<string | null>(null);
  const [reviewing, setReviewing] = useState<string | null>(null);
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [reviewComment, setReviewComment] = useState("");
  const [reviewError, setReviewError] = useState("");
  const [screen, setScreen] = useState<CollectorScreen>("home");
  const [editingPhoto, setEditingPhoto] = useState(false);
  const [personalInfoOpen, setPersonalInfoOpen] = useState(false);
  const today = useScheduleClock();

  const requestId = useRef(0);
  const userId = user?.id || "";
  const { readIds, removedIds, markRead, removeNotice, restoreNotices } =
    useNoticePreferences(userId);
  const noticeNavigation = useNoticeNavigation({ schedules: routes, forms, announcements });

  const load = useCallback(async () => {
    if (!userId) return;
    const current = ++requestId.current;
    setLoading(true);
    setError("");
    try {
      const latest = await loadSavedData(userId, () => loadCollectorData(userId));
      if (current !== requestId.current) return;
      setRoutes(latest.routes);
      setForms(latest.forms);
      setAnnouncements(latest.announcements);
    } catch (cause) {
      if (current === requestId.current)
        setError(cause instanceof Error ? cause.message : "Could not load assignments.");
    } finally {
      if (current === requestId.current) setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    void load();
  }, [load, offline, syncRevision, profile?.zone]);
  const watched: WatchedTable[] = [
    { table: "announcements" },
    { table: "schedules" },
    { table: "compliance_forms" },
    { table: "collector_zone_assignments" },
  ];
  useSupabaseSync(!offline && userId ? `collector:${userId}` : "", watched, load);
  const visible = distinctResidentCollections(
    assignedUpcoming(routes, userId || "", today).map((schedule) => ({
      date: nextOccurrence(schedule, today, { includeElapsedToday: true })!,
      schedule,
    })),
  )
    .map((item) => item.schedule)
    .filter((route) => period === "all" || isInPeriod(route, period, today))
    .sort((a, b) => (nextOccurrence(a, today) || "").localeCompare(nextOccurrence(b, today) || ""));
  const collected = routes.filter((route) => {
    if (route.status !== "Completed" || route.collector_id !== userId) return false;
    if (period === "all") return true;
    const key =
      collectionDate(route) || (route.updated_at ? dateKey(new Date(route.updated_at)) : null);
    const start = dateKey(today);
    return key && key >= start && key <= addCalendarDays(start, period === "today" ? 0 : 6);
  }).length;
  const pendingForms = forms.filter((form) => form.status === "Under Review").length;
  const notices = collectorNotices(routes, announcements, forms).filter(
    (notice) => !removedIds.has(notice.id),
  );
  usePushNoticeNavigation(
    noticeNavigation.open,
    () => setScreen("notifications"),
    notices,
    markRead,
  );
  const pushMessage = usePushMessage();
  const unread = notices.filter((notice) => !readIds.has(notice.id)).length;

  function complete(route: Schedule) {
    Alert.alert("Complete collection?", `Mark the collection in ${route.zone} as completed?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Complete",
        onPress: async () => {
          if (!userId) return;
          setSaving(route.id);
          try {
            const result = await saveCollectionComplete(
              userId,
              route.id,
              `${route.zone} · ${displayDate(route)}`,
            );
            await load();
            if (result.queued)
              Alert.alert(
                "Update saved on this phone",
                "This collection will be marked complete after syncing. View pending items in Saved actions.",
              );
          } catch (cause) {
            Alert.alert(
              "Could not update collection",
              cause instanceof Error ? cause.message : "Please try again.",
            );
          } finally {
            setSaving(null);
          }
        },
      },
    ]);
  }

  function review(form: PreparedForm, decision: ComplianceDecision) {
    if (decision === "Rejected") {
      setRejectingId(form.id);
      setReviewComment("");
      setReviewError("");
      return;
    }
    const approved = decision === "Verified";
    Alert.alert(
      approved ? "Approve compliance form?" : "Disapprove compliance form?",
      `${approved ? "Approve" : "Disapprove"} the declaration for ${form.household_address || "this household"}?`,
      [
        { text: "Cancel", style: "cancel" },
        {
          text: approved ? "Approve" : "Disapprove",
          style: approved ? "default" : "destructive",
          onPress: async () => {
            setReviewing(form.id);
            try {
              const result = await saveComplianceReview(
                userId,
                form.id,
                decision,
                "",
                form.household_address || undefined,
              );
              await load();
              Alert.alert(
                result.queued
                  ? "Decision saved on this phone"
                  : approved
                    ? "Form approved"
                    : "Form disapproved",
                result.queued
                  ? "Your decision will sync when you reconnect and open the app."
                  : "The resident and barangay portal will reflect this decision.",
              );
            } catch (cause) {
              Alert.alert(
                "Could not review form",
                cause instanceof Error ? cause.message : "Please refresh and try again.",
              );
            } finally {
              setReviewing(null);
            }
          },
        },
      ],
    );
  }

  async function disapprove(form: PreparedForm) {
    if (reviewing) return;
    if (!reviewComment.trim()) {
      setReviewError("Please explain why this form is disapproved.");
      return;
    }
    setReviewing(form.id);
    setReviewError("");
    try {
      const result = await saveComplianceReview(
        userId,
        form.id,
        "Rejected",
        reviewComment,
        form.household_address || undefined,
      );
      setRejectingId(null);
      setReviewComment("");
      await load();
      Alert.alert(
        result.queued ? "Decision saved on this phone" : "Form disapproved",
        result.queued
          ? "Your decision and comment will sync when you reconnect and open the app."
          : "Your comment is now visible to the resident.",
      );
    } catch (cause) {
      setReviewError(cause instanceof Error ? cause.message : "Please refresh and try again.");
    } finally {
      setReviewing(null);
    }
  }

  function renderForm(form: PreparedForm) {
    return (
      <EcoCard key={form.id} appearance="light" style={styles.householdDetail}>
        <Text style={styles.details}>
          Assigned collection:{" "}
          {routes.find((route) => route.id === form.schedule_id)?.zone ||
            form.collection_zone ||
            "Your assigned route"}
        </Text>
        <View style={styles.formHeader}>
          <Text style={[styles.householdTitle, styles.formAddress]}>
            📍 {form.household_address || "Household address unavailable"}
          </Text>
          <Text
            style={[
              styles.formStatus,
              form.status === "Verified" && styles.formStatusApproved,
              form.status === "Rejected" && styles.formStatusRejected,
            ]}
          >
            {form.status === "Verified"
              ? "Approved"
              : form.status === "Rejected"
                ? "Disapproved"
                : "Pending review"}
          </Text>
        </View>
        <Text style={styles.details}>
          {(form.waste_types || []).join(", ") || "Waste type not specified"}
        </Text>
        <Text style={styles.details}>
          Collection date: {form.collection_date || "Not specified"}
        </Text>
        {form.remarks?.trim() ? (
          <Text style={styles.details}>
            Waste Declaration Details: {declarationText(form.remarks)}
          </Text>
        ) : null}
        {form.status === "Rejected" && !!form.review_comment && (
          <Text style={styles.details}>Disapproval comment: {form.review_comment}</Text>
        )}
        {form.status === "Under Review" && rejectingId === form.id && (
          <View style={{ gap: 8, marginTop: 10 }}>
            <Text style={styles.details}>Disapproval comment (required)</Text>
            <TextInput
              accessibilityLabel="Disapproval comment"
              placeholder="Explain what the resident needs to correct"
              placeholderTextColor={residentColors.muted}
              value={reviewComment}
              onChangeText={setReviewComment}
              multiline
              maxLength={1000}
              editable={!reviewing}
              style={styles.commentInput}
            />
            {!!reviewError && (
              <Text accessibilityRole="alert" style={styles.details}>
                {reviewError}
              </Text>
            )}
            <PrimaryButton
              appearance="light"
              label={reviewing === form.id ? "Saving..." : "Submit disapproval"}
              disabled={!!reviewing}
              onPress={() => disapprove(form)}
            />
            <PrimaryButton
              appearance="light"
              label="Cancel"
              secondary
              disabled={!!reviewing}
              onPress={() => {
                setRejectingId(null);
                setReviewComment("");
                setReviewError("");
              }}
            />
          </View>
        )}
        {form.status === "Under Review" && (
          <View style={styles.reviewActions}>
            <Pressable
              disabled={!!reviewing || rejectingId === form.id}
              onPress={() => review(form, "Verified")}
              style={[styles.reviewButton, styles.approveButton]}
            >
              <Text style={styles.reviewButtonText}>
                {reviewing === form.id ? "Saving..." : "Approve"}
              </Text>
            </Pressable>
            <Pressable
              disabled={!!reviewing || rejectingId === form.id}
              onPress={() => review(form, "Rejected")}
              style={[styles.reviewButton, styles.rejectButton]}
            >
              <Text style={styles.reviewButtonText}>Disapprove</Text>
            </Pressable>
          </View>
        )}
      </EcoCard>
    );
  }

  return (
    <ResidentBackdrop>
      <SafeAreaView style={styles.page}>
        <StatusBar style={isDark ? "light" : "dark"} />
        {screen === "profile" && <OfflineStatus compact />}
        <View style={styles.screenBody}>
          {screen === "notifications" ? (
            <NotificationsScreen
              appearance="light"
              notices={notices}
              readIds={readIds}
              role="collector"
              pushMessage={pushMessage}
              offline={offline}
              error={noticeNavigation.error || error}
              opening={noticeNavigation.opening}
              dismissedCount={removedIds.size}
              onRestore={restoreNotices}
              onRefresh={load}
              refreshing={loading}
              onBack={() => setScreen("home")}
              onReadAll={() => {
                markRead(notices.map((item) => item.id));
              }}
              onRead={(id) => markRead([id])}
              onOpen={(notice) => noticeNavigation.open(notice.destination)}
              onRemove={removeNotice}
            />
          ) : screen === "history" ? (
            <View style={{ flex: 1 }}>
              <ScreenHeading
                title="Collection"
                onBack={() => setScreen("home")}
                appearance="light"
              />
              <ScrollView
                contentContainerStyle={styles.main}
                refreshControl={
                  <RefreshControl
                    refreshing={loading}
                    onRefresh={() => void load()}
                    colors={[colors.green]}
                  />
                }
              >
                {routes.filter((route) => route.status === "Completed").length ? (
                  routes
                    .filter((route) => route.status === "Completed")
                    .map((route) => (
                      <EcoCard
                        key={route.id}
                        appearance="light"
                        style={{
                          borderLeftWidth: 3,
                          borderLeftColor: zoneColor(route.zone, route.notes),
                        }}
                      >
                        <ZoneLabel zone={route.zone} notes={route.notes} />
                        <Text style={styles.details}>
                          {displayDate(route)} · {route.waste_type}
                        </Text>
                        <Text style={styles.details}>{displayTime(route)} · Completed</Text>
                      </EcoCard>
                    ))
                ) : (
                  <EmptyState text="No completed collections yet." appearance="light" />
                )}
              </ScrollView>
            </View>
          ) : screen === "profile" ? (
            <View style={{ flex: 1 }}>
              <ScreenHeading
                title="Collector Profile"
                onBack={() => setScreen("home")}
                appearance="light"
              />
              <ScrollView contentContainerStyle={styles.main}>
                <ThemePicker />
                <EcoCard appearance="light">
                  <Pressable
                    onPress={() => setEditingPhoto((value) => !value)}
                    accessibilityRole="button"
                    accessibilityLabel="Change profile picture"
                    accessibilityState={{ expanded: editingPhoto }}
                    aria-expanded={editingPhoto}
                  >
                    <ProfileAvatar
                      name={profile?.full_name || null}
                      path={profile?.avatar_url || null}
                    />
                  </Pressable>
                  <Text style={styles.details}>Tap to change photo</Text>
                  <Text style={styles.zone}>{profile?.full_name || "Collector"}</Text>
                  <Text style={styles.details}>{user?.email}</Text>
                  <Text style={styles.details}>Assigned role: Waste Collector</Text>
                  <Text style={styles.details}>Contact: {profile?.phone || "Not set"}</Text>
                </EcoCard>
                {editingPhoto && (
                  <View>
                    <ProfileAccountSettings section="photo" />
                    <PrimaryButton
                      label="Done editing picture"
                      onPress={() => setEditingPhoto(false)}
                      appearance="light"
                      secondary
                    />
                  </View>
                )}
                <PrimaryButton
                  label="Personal Information"
                  onPress={() => setPersonalInfoOpen((value) => !value)}
                  appearance="light"
                  secondary
                />
                {personalInfoOpen && <ProfileAccountSettings section="password" />}
                <Pressable onPress={signOut} style={styles.complete}>
                  <GlassHighlight dark />
                  <Text style={styles.completeText}>Sign out</Text>
                </Pressable>
              </ScrollView>
            </View>
          ) : (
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
                <View style={styles.topRow}>
                  <View style={{ flex: 1, flexDirection: "row", alignItems: "center", gap: 7 }}>
                    <BrandLogo size={27} />
                    <Text style={styles.brand}>EcoBarangay · Collector</Text>
                  </View>
                  <Pressable onPress={signOut} style={styles.signOut} accessibilityRole="button">
                    <GlassHighlight radius={999} />
                    <Text style={styles.signOutText}>Sign out</Text>
                  </Pressable>
                </View>
                <Text style={styles.greeting}>
                  Hello, {profile?.full_name?.trim() || "Collector"}
                </Text>
                <Text style={styles.date}>
                  {today.toLocaleDateString("en-PH", {
                    timeZone: "Asia/Manila",
                    weekday: "long",
                    month: "long",
                    day: "numeric",
                  })}
                </Text>
              </View>
              <View style={styles.main}>
                <View style={styles.summary}>
                  {[
                    ["Assigned", visible.length + collected],
                    ["Collected", collected],
                    ["Remaining", visible.length],
                  ].map(([label, value]) => (
                    <View key={label} style={styles.summaryCard}>
                      <GlassHighlight />
                      <Text style={styles.summaryValue}>{value}</Text>
                      <Text style={styles.summaryLabel}>{label}</Text>
                    </View>
                  ))}
                </View>
                <View style={styles.tabs}>
                  {(["today", "week", "all"] as const).map((option) => (
                    <Pressable
                      key={option}
                      accessibilityRole="button"
                      accessibilityState={{ selected: option === period }}
                      onPress={() => setPeriod(option)}
                      style={[styles.tab, option === period && styles.tabActive]}
                    >
                      <GlassHighlight radius={999} dark={option === period} />
                      <Text style={[styles.tabText, option === period && styles.tabTextActive]}>
                        {option === "today"
                          ? "Today"
                          : option === "week"
                            ? "Next 7 days"
                            : "All assigned"}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                {pendingForms > 0 && (
                  <PrimaryButton
                    appearance="light"
                    label={`${pendingForms} ${pendingForms === 1 ? "form needs" : "forms need"} review · View assigned collections`}
                    onPress={() => setPeriod("all")}
                    secondary
                  />
                )}
                <View style={styles.sectionHead}>
                  <Text style={styles.sectionTitle}>Your collection schedule</Text>
                  <Pressable onPress={load}>
                    <Text style={styles.refresh}>Refresh</Text>
                  </Pressable>
                </View>
                <Text style={styles.collectionPolicy}>
                  {collectionPolicyTitle}. Collect only properly segregated household waste.
                </Text>
                {loading ? (
                  <LoadingState text="Loading your assigned collections..." appearance="light" />
                ) : error ? (
                  <ErrorState text={error} onRetry={() => void load()} />
                ) : visible.length === 0 ? (
                  <EmptyState
                    appearance="light"
                    text={
                      period === "all"
                        ? "No collections assigned yet."
                        : `No collections assigned ${period === "today" ? "for today" : "this week"}.`
                    }
                  />
                ) : (
                  visible.map((route) => {
                    const routeForms = forms.filter((form) => form.schedule_id === route.id);
                    const approved = routeForms.filter(
                      (form) =>
                        form.collection_date ===
                          nextOccurrence(route, today, { includeElapsedToday: true }) &&
                        form.ready_for_pickup &&
                        form.status === "Verified",
                    ).length;
                    const pending = routeForms.filter(
                      (form) => form.status === "Under Review",
                    ).length;
                    return (
                      <EcoCard
                        key={route.id}
                        appearance="light"
                        style={[
                          styles.routeCard,
                          {
                            borderLeftWidth: 3,
                            borderLeftColor: zoneColor(route.zone, route.notes),
                          },
                        ]}
                      >
                        <View style={styles.cardTop}>
                          <Text style={styles.routeDate}>
                            {nextOccurrence(route, today, { includeElapsedToday: true })} ·{" "}
                            {displayDate(route)}
                            {nextOccurrence(route, today) !==
                            nextOccurrence(route, today, { includeElapsedToday: true })
                              ? " · Overdue today"
                              : ""}
                          </Text>
                          <Text
                            style={[styles.badge, route.status === "Completed" && styles.badgeDone]}
                          >
                            {route.status || "Scheduled"}
                          </Text>
                        </View>
                        <ZoneLabel zone={route.zone} notes={route.notes} />
                        <Text style={styles.details}>
                          {displayTime(route)} · {route.waste_type || "Waste type pending"}
                        </Text>
                        <View style={styles.households}>
                          <GlassHighlight />
                          <Text style={styles.householdTitle}>
                            {approved} approved {approved === 1 ? "household" : "households"}{" "}
                            prepared for this collection
                          </Text>
                          {pending > 0 && (
                            <Text style={styles.pendingText}>
                              {pending} {pending === 1 ? "form needs" : "forms need"} review
                            </Text>
                          )}
                        </View>
                        {route.status !== "Completed" && (
                          <Pressable
                            disabled={saving === route.id}
                            onPress={() => complete(route)}
                            style={styles.complete}
                          >
                            <GlassHighlight dark />
                            <Text style={styles.completeText}>
                              {saving === route.id ? "Saving..." : "Mark collection complete"}
                            </Text>
                          </Pressable>
                        )}
                      </EcoCard>
                    );
                  })
                )}
                <View style={styles.announcements}>
                  <Text accessibilityRole="header" style={styles.sectionTitle}>
                    Resident Compliance Forms
                  </Text>
                  <Text style={styles.details}>
                    Resident declarations from Zone 1–6, including future dates.
                  </Text>
                  {loading ? (
                    <LoadingState text="Loading resident forms..." appearance="light" />
                  ) : error ? (
                    <ErrorState text={error} onRetry={() => void load()} />
                  ) : forms.length ? (
                    <>{forms.map(renderForm)}</>
                  ) : (
                    <EmptyState
                      appearance="light"
                      text="No resident compliance forms from Zone 1–6 yet."
                    />
                  )}
                </View>
                <View style={styles.announcements}>
                  <Text style={styles.sectionTitle}>Barangay Announcements</Text>
                  {announcements.length ? (
                    announcements
                      .slice(0, 5)
                      .map((item) => (
                        <AnnouncementCard
                          key={item.id}
                          announcement={item}
                          appearance="light"
                          collectionZones={routes.filter((route) => route.status !== "Cancelled")}
                        />
                      ))
                  ) : (
                    <EmptyState text="No published announcements yet." appearance="light" />
                  )}
                </View>
              </View>
            </ScrollView>
          )}
        </View>
        <View style={styles.bottomNav}>
          <GlassHighlight radius={999} />
          {collectorTabs.map(({ icon, label, screen: target }) => (
            <Pressable
              key={target}
              accessibilityRole="tab"
              accessibilityLabel={label}
              accessibilityState={{ selected: screen === target }}
              aria-selected={screen === target}
              onPress={() => setScreen(target)}
              style={({ pressed }) => [
                styles.navItem,
                screen === target && styles.navActive,
                pressed && styles.pressed,
              ]}
            >
              {screen === target && <GlassHighlight radius={999} />}
              {screen === target && <View style={styles.navIndicator} />}
              <View
                style={styles.navIcon}
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants"
              >
                <SymbolView
                  name={icon}
                  size={23}
                  tintColor={screen === target ? residentColors.green : residentColors.muted}
                />
                {target === "notifications" && unread > 0 && (
                  <Text style={styles.unreadBadge}>{unread > 99 ? "99+" : unread}</Text>
                )}
              </View>
              <Text style={[styles.navLabel, screen === target && styles.navTextActive]}>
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
            renderCollectorForm={renderForm}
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
  const { colors, residentColors, residentGlass, literal } = theme;
  return StyleSheet.create({
    commentInput: {
      minHeight: 96,
      borderWidth: 1,
      borderColor: residentColors.border,
      borderRadius: 14,
      padding: 12,
      color: residentColors.ink,
      backgroundColor: residentColors.surface,
      textAlignVertical: "top",
    },
    page: { flex: 1, backgroundColor: "transparent" },
    screenBody: { flex: 1, width: "100%", maxWidth: 600, alignSelf: "center" },
    scroll: { paddingBottom: 24 },
    hero: {
      backgroundColor: "transparent",
      paddingHorizontal: 20,
      paddingTop: 18,
      paddingBottom: 24,
    },
    topRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    brand: { color: residentColors.muted, fontSize: 12, fontWeight: "800", flexShrink: 1 },
    signOut: {
      ...residentGlass,
      borderRadius: 999,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    signOutText: { color: residentColors.green, fontSize: 12, fontWeight: "800" },
    greeting: { marginTop: 22, color: literal("#fff", "text"), fontSize: 25, fontWeight: "900" },
    date: { marginTop: 7, color: residentColors.muted, fontSize: 12 },
    main: { paddingHorizontal: 20, paddingBottom: 22 },
    announcements: { marginTop: 24 },
    summary: { flexDirection: "row", gap: 9, marginBottom: 22 },
    summaryCard: {
      ...residentGlass,
      flex: 1,
      minWidth: 0,
      borderRadius: 23,
      paddingVertical: 18,
      alignItems: "center",
    },
    summaryValue: { fontSize: 28, fontWeight: "900", color: residentColors.green },
    summaryLabel: { marginTop: 6, color: residentColors.muted, fontSize: 11 },
    tabs: { flexDirection: "row", gap: 10, marginBottom: 21 },
    tab: {
      ...residentGlass,
      flex: 1,
      alignItems: "center",
      paddingVertical: 11,
      borderRadius: 999,
    },
    tabActive: {
      backgroundColor: residentColors.greenSoft,
      borderColor: literal("rgba(185,237,123,0.38)", "border"),
    },
    tabText: { color: residentColors.muted, fontSize: 13, fontWeight: "700" },
    tabTextActive: { color: residentColors.green },
    sectionHead: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 6,
    },
    sectionTitle: { color: residentColors.ink, fontSize: 14, fontWeight: "800", flexShrink: 1 },
    collectionPolicy: { color: residentColors.muted, fontSize: 13, lineHeight: 19 },
    refresh: { color: colors.limeSoft, fontSize: 13, fontWeight: "800", padding: 8 },
    empty: { textAlign: "center", color: colors.muted, paddingTop: 44, fontSize: 15 },
    error: { textAlign: "center", color: colors.danger, paddingTop: 35 },
    routeCard: {
      borderRadius: 26,
      padding: 18,
      marginTop: 12,
    },
    cardTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    routeDate: { fontSize: 13, fontWeight: "800", color: colors.ink },
    badge: {
      fontSize: 11,
      fontWeight: "800",
      color: colors.warning,
      backgroundColor: literal("rgba(253,230,138,0.14)", "surface"),
      borderRadius: 20,
      overflow: "hidden",
      paddingHorizontal: 9,
      paddingVertical: 5,
    },
    badgeDone: {
      color: colors.limeSoft,
      backgroundColor: literal("rgba(158,232,47,0.13)", "surface"),
    },
    zone: { fontSize: 19, fontWeight: "900", color: residentColors.ink, marginTop: 13 },
    details: { fontSize: 12, lineHeight: 18, color: residentColors.muted, marginTop: 6 },
    households: {
      backgroundColor: residentColors.greenSoft,
      borderRadius: 18,
      padding: 12,
      marginTop: 13,
      borderWidth: 1,
      borderColor: residentColors.border,
    },
    householdDetail: {
      backgroundColor: residentColors.surfaceSoft,
      borderRadius: 18,
      padding: 10,
      marginTop: 6,
      borderWidth: 1,
      borderColor: residentColors.border,
    },
    householdTitle: { color: colors.muted, fontSize: 12, fontWeight: "700" },
    pendingText: { color: colors.warning, fontSize: 12, fontWeight: "800", marginTop: 5 },
    formHeader: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
    formAddress: { flex: 1, color: colors.ink },
    formStatus: {
      color: colors.warning,
      backgroundColor: literal("rgba(253,230,138,0.14)", "surface"),
      borderRadius: 12,
      overflow: "hidden",
      paddingHorizontal: 8,
      paddingVertical: 4,
      fontSize: 10,
      fontWeight: "800",
    },
    formStatusApproved: {
      color: colors.limeSoft,
      backgroundColor: literal("rgba(158,232,47,0.13)", "surface"),
    },
    formStatusRejected: { color: colors.danger, backgroundColor: colors.dangerSurface },
    reviewActions: { flexDirection: "row", gap: 8, marginTop: 12 },
    reviewButton: {
      flex: 1,
      borderRadius: 999,
      alignItems: "center",
      paddingVertical: 12,
      minHeight: 44,
    },
    approveButton: { backgroundColor: colors.green },
    rejectButton: { backgroundColor: literal("#8b2635", "surface") },
    reviewButtonText: { color: "#fff", fontSize: 12, fontWeight: "800" },
    complete: {
      backgroundColor: literal("#28794b", "surface"),
      borderWidth: 1,
      borderColor: literal("rgba(167,234,192,0.3)", "border"),
      borderRadius: 999,
      alignItems: "center",
      paddingVertical: 12,
      marginTop: 15,
    },
    completeText: { color: "#fff", fontWeight: "800" },
    bottomNav: {
      ...residentGlass,
      flexDirection: "row",
      backgroundColor: literal("rgba(7,35,21,0.94)", "surface"),
      borderRadius: 999,
      width: "94%",
      maxWidth: 460,
      alignSelf: "center",
      marginBottom: 10,
      paddingHorizontal: 5,
      paddingVertical: 6,
    },
    navItem: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      minHeight: 57,
      borderRadius: 999,
      gap: 3,
      marginHorizontal: 2,
    },
    navActive: {
      backgroundColor: literal("rgba(120,211,131,0.16)", "surface"),
    },
    navIcon: { width: 25, height: 25, alignItems: "center", justifyContent: "center" },
    navLabel: { color: residentColors.muted, fontSize: 10, fontWeight: "700" },
    navTextActive: { color: residentColors.green },
    navIndicator: {
      position: "absolute",
      top: 0,
      width: 18,
      height: 3,
      borderRadius: 2,
      backgroundColor: colors.lime,
    },
    unreadBadge: {
      position: "absolute",
      top: -5,
      right: -9,
      minWidth: 16,
      paddingHorizontal: 3,
      height: 16,
      borderRadius: 8,
      overflow: "hidden",
      backgroundColor: literal("#d84c56", "surface"),
      color: literal("#fff", "text"),
      fontSize: 9,
      fontWeight: "900",
      lineHeight: 16,
      textAlign: "center",
    },
    pressed: { opacity: 0.85, transform: [{ scale: 0.97 }] },
  });
}
