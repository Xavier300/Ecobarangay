import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { useState } from "react";
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import {
  EcoCard,
  EmptyState,
  ErrorState,
  LoadingState,
  ScreenHeading,
  SectionTitle,
} from "../components/EcoUi";
import type { ResidentReport } from "../services/resident";
import { reportReviewTime, reportStatusHistory } from "../shared/reportReview";

export function ReportHistoryScreen({
  reports,
  onBack,
  onRefresh,
  refreshing,
  error,
  initialExpandedId = "",
}: {
  reports: ResidentReport[];
  onBack: () => void;
  onRefresh: () => Promise<void>;
  refreshing: boolean;
  error: string;
  initialExpandedId?: string;
}) {
  const { styles, residentColors } = useThemedStyles(createStyles);
  const [expandedId, setExpandedId] = useState(initialExpandedId);

  return (
    <View style={styles.page}>
      <ScreenHeading title="History" onBack={onBack} appearance="light" />
      <ScrollView
        contentContainerStyle={styles.content}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            tintColor={residentColors.green}
          />
        }
      >
        <SectionTitle appearance="light">My Reports</SectionTitle>
        {!!error && <ErrorState text={error} onRetry={() => void onRefresh()} />}
        {refreshing && !reports.length ? (
          <LoadingState text="Loading your report history..." appearance="light" />
        ) : reports.length ? (
          reports.map((item) => (
            <EcoCard key={item.id} appearance="light">
              <Text style={styles.title}>
                {item.title || "Illegal Dumping Report"} · {item.severity}
              </Text>
              <Text style={styles.muted}>📍 {item.location || "Location unavailable"}</Text>
              <Text style={styles.muted}>
                {new Date(item.created_at).toLocaleDateString("en-PH", {
                  month: "short",
                  day: "numeric",
                  year: "numeric",
                })}
              </Text>
              <Text style={[styles.status, item.status === "Hazardous" && styles.hazardous]}>
                {item.status}
                {item.status === "Hazardous" ? " — special attention required" : ""}
              </Text>
              {!!(item.official_notes || (!item.history && item.rejection_reason)) && (
                <Text style={styles.description}>
                  Official Notes: {item.official_notes || (!item.history && item.rejection_reason)}
                </Text>
              )}
              {!!item.reviewed_at && (
                <Text style={styles.muted}>Updated: {reportReviewTime(item.reviewed_at)}</Text>
              )}
              {!!item.has_hazardous_history && (
                <Text style={styles.description}>
                  Hazardous classification recorded — retained after resolution.
                </Text>
              )}
              {!!item.description && <Text style={styles.description}>{item.description}</Text>}
              <Pressable
                accessibilityRole="button"
                accessibilityState={{ expanded: expandedId === item.id }}
                onPress={() => setExpandedId(expandedId === item.id ? "" : item.id)}
                style={styles.historyButton}
              >
                <Text style={styles.title}>
                  {expandedId === item.id
                    ? "Hide report details"
                    : "View report details and history"}
                </Text>
              </Pressable>
              {expandedId === item.id && (
                <View>
                  <Text style={styles.muted}>Reference: {item.id}</Text>
                  <Text style={styles.title}>Complete status history</Text>
                  {reportStatusHistory(item).map((entry) => (
                    <View key={entry.id} style={styles.historyEntry}>
                      <Text style={styles.title}>
                        {entry.status}
                        {entry.legacy ? " (legacy record)" : ""}
                      </Text>
                      <Text style={styles.description}>
                        Official Notes: {entry.notes || "No additional note recorded."}
                      </Text>
                      <Text style={styles.muted}>
                        {entry.reviewer_name ||
                          (entry.legacy ? "Previous record" : "Resident submission")}
                        {" · "}
                        {reportReviewTime(entry.changed_at)}
                      </Text>
                      {entry.hazardous && (
                        <Text style={[styles.status, styles.hazardous]}>
                          Hazardous classification
                        </Text>
                      )}
                    </View>
                  ))}
                  {!item.history?.length && (
                    <Text style={styles.muted}>
                      Connect and refresh to load the complete history.
                    </Text>
                  )}
                </View>
              )}
            </EcoCard>
          ))
        ) : (
          !error && (
            <EmptyState
              text="No reports yet. Use the Report tab to submit one."
              appearance="light"
            />
          )
        )}
      </ScrollView>
    </View>
  );
}

function createStyles(theme: AppTheme) {
  const { residentColors } = theme;
  return StyleSheet.create({
    page: { flex: 1, backgroundColor: "transparent" },
    content: { padding: 16, paddingBottom: 35 },
    title: { color: residentColors.ink, fontSize: 14, fontWeight: "900" },
    muted: { color: residentColors.muted, fontSize: 12, marginTop: 6 },
    status: {
      alignSelf: "flex-start",
      backgroundColor: residentColors.greenSoft,
      color: residentColors.green,
      borderRadius: 12,
      paddingHorizontal: 9,
      paddingVertical: 5,
      overflow: "hidden",
      fontSize: 11,
      fontWeight: "800",
      marginTop: 8,
    },
    description: { color: residentColors.muted, fontSize: 12, lineHeight: 18, marginTop: 9 },
    historyButton: { paddingVertical: 14, minHeight: 48 },
    historyEntry: {
      borderTopWidth: 1,
      borderTopColor: residentColors.greenSoft,
      paddingVertical: 12,
    },
    hazardous: { color: residentColors.danger, backgroundColor: theme.colors.dangerSurface },
  });
}
