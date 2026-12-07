import { useScheduleClock } from "../shared/useScheduleClock";
import { collectionPolicyDetails, collectionPolicyTitle } from "../shared/collectionPolicy";
import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { useMemo, useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import { EcoCard, EmptyState, ScreenHeading, SectionTitle } from "../components/EcoUi";
import { ZoneLabel } from "../components/ZoneLabel";
import { nextCollectionDates } from "../services/resident";
import {
  dateKey,
  displayDate,
  displayTime,
  latestReleasedSchedule,
  type Schedule,
} from "../shared/schedule";
import {
  canonicalServiceZone,
  standardZones,
  zoneColor,
  zoneColorName,
} from "../shared/serviceAreas";

const weekdays = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

export function ScheduleScreen({
  schedules,
  zone,
  onBack,
  onRefresh,
  refreshing,
  initialDate,
}: {
  schedules: Schedule[];
  zone: string;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  refreshing: boolean;
  initialDate?: string;
}) {
  const { styles, colors } = useThemedStyles(createStyles);

  const [month, setMonth] = useState(() => {
    const date = new Date(`${initialDate || dateKey(new Date())}T12:00:00`);
    return new Date(date.getFullYear(), date.getMonth(), 1);
  });
  const [selected, setSelected] = useState(() => initialDate || dateKey(new Date()));
  const now = useScheduleClock();
  const [historyExpanded, setHistoryExpanded] = useState(false);
  const history = schedules.filter((item) => ["Completed", "Missed"].includes(item.status));
  const [guideExpanded, setGuideExpanded] = useState(false);
  const firstDay = month.getDay();
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const occurrences = useMemo(
    () =>
      nextCollectionDates(
        schedules,
        `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-01`,
        daysInMonth,
        now,
      ),
    [schedules, month, daysInMonth, now],
  );
  const byDate = new Map<string, Schedule[]>();
  for (const item of occurrences)
    byDate.set(item.date, [...(byDate.get(item.date) || []), item.schedule]);
  const chosen = byDate.get(selected) || [];
  const zoneGuide = useMemo(
    () =>
      standardZones.map((label) => ({
        zone: label,
        schedule: latestReleasedSchedule(
          schedules.filter((item) => canonicalServiceZone(item.zone) === label),
        ),
      })),
    [schedules],
  );
  const ownSchedule = zoneGuide.find((item) => item.zone === canonicalServiceZone(zone))?.schedule;

  function changeMonth(delta: number) {
    const next = new Date(month.getFullYear(), month.getMonth() + delta, 1);
    setMonth(next);
    setSelected(`${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, "0")}-01`);
  }
  return (
    <View style={styles.page}>
      <ScreenHeading title="Collection Schedule" onBack={onBack} appearance="light" />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            colors={[colors.green]}
          />
        }
      >
        <View style={styles.zone}>
          <ZoneLabel zone={zone} notes={ownSchedule?.notes} />
        </View>
        <EcoCard appearance="light">
          <Text accessibilityRole="header" style={styles.guideTitle}>
            {collectionPolicyTitle}
          </Text>
          <Text style={styles.guideBody}>{collectionPolicyDetails}</Text>
        </EcoCard>
        <EcoCard appearance="light">
          <Pressable
            onPress={() => setGuideExpanded((expanded) => !expanded)}
            accessibilityRole="button"
            accessibilityLabel="Zone color guide"
            accessibilityState={{ expanded: guideExpanded }}
            aria-expanded={guideExpanded}
            style={styles.guideToggle}
          >
            <Text style={styles.guideTitle}>Zone color guide</Text>
            <Text
              style={styles.guideChevron}
              accessibilityElementsHidden
              importantForAccessibility="no"
            >
              {guideExpanded ? "⌃" : "⌄"}
            </Text>
          </Pressable>
          {guideExpanded && (
            <>
              <Text style={styles.guideBody}>
                Find your zone below, then match its color and number to the collection cards. Check
                the date and time before preparing your segregated waste.
              </Text>
              <Text style={styles.guideBody}>
                Calendar dots use the same zone colors. Multiple dots mean different zones have
                collections on that date. Tap the date to see the details.
              </Text>
              <View style={styles.guideRows}>
                {zoneGuide.map(({ zone: label, schedule }) => (
                  <View key={label} style={styles.guideRow}>
                    <ZoneLabel zone={label} notes={schedule?.notes} />
                    <Text style={styles.guideColor}>{zoneColorName(label, schedule?.notes)}</Text>
                  </View>
                ))}
              </View>
              <Text style={styles.guideBody}>
                Official schedule colors apply when available. Other zones show default colors. A
                color label does not mean a collection has been scheduled.
              </Text>
            </>
          )}
        </EcoCard>
        <EcoCard appearance="light" style={styles.calendarCard}>
          <View style={styles.monthRow}>
            <Pressable onPress={() => changeMonth(-1)} style={styles.arrow}>
              <Text style={styles.arrowText}>‹</Text>
            </Pressable>
            <Text style={styles.monthTitle}>
              {month.toLocaleDateString("en-PH", { month: "long", year: "numeric" })}
            </Text>
            <Pressable onPress={() => changeMonth(1)} style={styles.arrow}>
              <Text style={styles.arrowText}>›</Text>
            </Pressable>
          </View>
          <View style={styles.grid}>
            {weekdays.map((day) => (
              <Text key={day} style={styles.weekday}>
                {day}
              </Text>
            ))}
            {Array.from({ length: firstDay }, (_, index) => (
              <View key={`blank-${index}`} style={styles.cell} />
            ))}
            {Array.from({ length: daysInMonth }, (_, index) => {
              const day = index + 1;
              const key = `${month.getFullYear()}-${String(month.getMonth() + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
              const daySchedules = byDate.get(key) || [];
              const dayZones = zoneGuide.filter((item) =>
                daySchedules.some((schedule) => canonicalServiceZone(schedule.zone) === item.zone),
              );
              const active = selected === key;
              return (
                <Pressable
                  key={key}
                  onPress={() => setSelected(key)}
                  style={[styles.cell, active && styles.cellActive]}
                  accessibilityRole="button"
                  accessibilityLabel={`${key}${dayZones.length ? `, collection scheduled for ${dayZones.map((item) => item.zone).join(", ")}` : ""}`}
                >
                  <Text style={[styles.day, active && styles.dayActive]}>{day}</Text>
                  {dayZones.length > 0 && (
                    <View style={styles.calendarDots}>
                      {dayZones.map((item) => (
                        <View
                          key={item.zone}
                          testID={`calendar-dot-${key}-${item.zone}`}
                          style={[
                            styles.dot,
                            { backgroundColor: zoneColor(item.zone, item.schedule?.notes) },
                          ]}
                          accessibilityElementsHidden
                          importantForAccessibility="no"
                        />
                      ))}
                    </View>
                  )}
                </Pressable>
              );
            })}
          </View>
        </EcoCard>
        <SectionTitle appearance="light">Collections</SectionTitle>
        <Text style={styles.collectionDate}>
          {new Date(`${selected}T12:00:00`).toLocaleDateString("en-PH", {
            month: "long",
            day: "numeric",
            year: "numeric",
          })}
        </Text>
        {chosen.length ? (
          chosen.map((schedule) => (
            <EcoCard
              key={schedule.id}
              appearance="light"
              style={[
                styles.collectionCard,
                { borderLeftWidth: 3, borderLeftColor: zoneColor(schedule.zone, schedule.notes) },
              ]}
            >
              <View
                style={[
                  styles.dateBadge,
                  {
                    borderWidth: 1,
                    borderColor: zoneColor(schedule.zone, schedule.notes),
                    backgroundColor: `${zoneColor(schedule.zone, schedule.notes)}24`,
                  },
                ]}
              >
                <Text style={styles.dateNumber}>
                  {canonicalServiceZone(schedule.zone)?.slice(-1)}
                </Text>
                <Text style={styles.dateMonth}>ZONE</Text>
              </View>
              <View style={styles.collectionBody}>
                <ZoneLabel zone={schedule.zone} notes={schedule.notes} />
                <Text style={styles.cardBody}>{displayTime(schedule)}</Text>
                <Text style={styles.cardBody}>{schedule.waste_type || "Waste type pending"}</Text>
                <Text style={styles.badge}>{schedule.status}</Text>
              </View>
            </EcoCard>
          ))
        ) : (
          <EmptyState text="No collection scheduled for this date." appearance="light" />
        )}
        {history.length > 0 && (
          <EcoCard appearance="light">
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ expanded: historyExpanded }}
              onPress={() => setHistoryExpanded((value) => !value)}
              style={styles.guideToggle}
            >
              <Text style={styles.guideTitle}>Collection history ({history.length})</Text>
              <Text style={styles.guideChevron}>{historyExpanded ? "-" : "+"}</Text>
            </Pressable>
            {historyExpanded &&
              history.map((item) => (
                <View key={item.id} style={styles.guideRows}>
                  <ZoneLabel zone={item.zone} notes={item.notes} />
                  <Text style={styles.cardBody}>
                    {displayDate(item)} · {displayTime(item)}
                  </Text>
                  <Text style={styles.cardBody}>
                    {item.waste_type} · {item.status}
                  </Text>
                </View>
              ))}
          </EcoCard>
        )}
      </ScrollView>
    </View>
  );
}

function createStyles(theme: AppTheme) {
  const { residentColors, literal } = theme;
  return StyleSheet.create({
    guideToggle: {
      minHeight: 44,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    guideChevron: { color: residentColors.ink, fontSize: 22 },
    guideTitle: { color: residentColors.ink, fontSize: 14, fontWeight: "900" },
    guideBody: { color: residentColors.muted, fontSize: 12, lineHeight: 18, marginTop: 8 },
    guideRows: { gap: 10, marginTop: 14 },
    guideRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    guideColor: {
      color: residentColors.ink,
      fontSize: 12,
      fontWeight: "700",
      flex: 1,
      textAlign: "right",
    },
    page: { flex: 1, backgroundColor: "transparent" },
    content: { padding: 16, paddingBottom: 30 },
    zone: {
      alignSelf: "flex-start",
      backgroundColor: residentColors.greenSoft,
      borderRadius: 20,
      paddingHorizontal: 13,
      paddingVertical: 8,
      marginBottom: 12,
    },
    zoneText: { color: residentColors.green, fontWeight: "900", fontSize: 11 },
    calendarCard: { paddingHorizontal: 8, paddingTop: 12 },
    monthRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 16,
    },
    monthTitle: { color: residentColors.ink, fontWeight: "900", fontSize: 16 },
    arrow: {
      width: 36,
      height: 36,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
      borderColor: residentColors.border,
      borderRadius: 11,
    },
    arrowText: { color: residentColors.ink, fontSize: 24 },
    grid: { flexDirection: "row", flexWrap: "wrap" },
    weekday: {
      width: "14.285%",
      textAlign: "center",
      color: residentColors.muted,
      fontSize: 11,
      fontWeight: "800",
      marginBottom: 10,
    },
    cell: {
      width: "14.285%",
      height: 55,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 10,
    },
    cellActive: { backgroundColor: literal("#286443", "surface") },
    day: { color: residentColors.ink, fontSize: 13, fontWeight: "800" },
    dayActive: { color: literal("#ffffff", "text") },
    calendarDots: {
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "center",
      gap: 2,
      maxWidth: 24,
      marginTop: 3,
    },
    dot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      borderWidth: 1,
      borderColor: literal("rgba(255,255,255,0.45)", "border"),
    },
    cardTitle: { color: residentColors.ink, fontSize: 14, fontWeight: "900" },
    collectionDate: {
      color: residentColors.muted,
      fontSize: 13,
      fontWeight: "700",
      marginBottom: 12,
    },
    cardBody: { color: residentColors.muted, fontSize: 11, marginTop: 4 },
    badge: {
      alignSelf: "flex-start",
      color: residentColors.green,
      backgroundColor: residentColors.greenSoft,
      fontSize: 11,
      fontWeight: "800",
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 12,
      overflow: "hidden",
      marginTop: 8,
    },
    collectionCard: { flexDirection: "row", alignItems: "center", gap: 13, padding: 12 },
    collectionBody: { flex: 1 },
    dateBadge: {
      width: 56,
      height: 56,
      borderRadius: 14,
      backgroundColor: residentColors.greenDark,
      alignItems: "center",
      justifyContent: "center",
    },
    dateNumber: {
      color: literal("#ffffff", "text"),
      fontSize: 20,
      fontWeight: "900",
      lineHeight: 22,
    },
    dateMonth: { color: literal("#ffffff", "text"), fontSize: 9, fontWeight: "900" },
  });
}
