import { useState, useSyncExternalStore } from "react";
import { declarationText } from "../shared/wasteDeclaration";
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import { useAuth } from "../auth/AuthProvider";
import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { ChoiceChip, EcoCard, EmptyState, PrimaryButton, SectionTitle } from "../components/EcoUi";
import { ProfileIcon } from "../components/ProfileIcon";
import { discardSavedAction } from "../offline/actions";
import {
  actionIsSyncing,
  offlineRevision,
  pendingActions,
  retryActions,
  subscribeOffline,
} from "../offline/store";
import type { ComplianceForm } from "../services/resident";
import {
  complianceEvents,
  complianceStatus,
  friendlyCollectionDate,
  wasteCategoryLabels,
} from "../shared/compliancePresentation";
import { exactNoticeTime } from "../shared/notifications";
import { collectionDate, type Schedule } from "../shared/schedule";
import { contactBarangay } from "./contactBarangay";

export function ComplianceHistory({
  userId,
  zone,
  forms,
  weights,
  schedules,
  historyOnly,
  focusedForm,
  onGuide,
}: {
  userId: string;
  zone: string;
  forms: ComplianceForm[];
  weights: Record<string, number>;
  schedules: Schedule[];
  historyOnly: boolean;
  focusedForm: boolean;
  onGuide: () => void;
}) {
  const { styles, residentColors } = useThemedStyles(createStyles);
  const { refreshRole, refreshing: checking } = useAuth();
  useSyncExternalStore(subscribeOffline, offlineRevision, offlineRevision);
  const [filter, setFilter] = useState("All");
  const [expanded, setExpanded] = useState(focusedForm ? forms[0]?.id || "" : "");
  const [syncError, setSyncError] = useState("");
  const saved =
    userId && !historyOnly
      ? pendingActions(userId).filter(
          (action) =>
            action.role === "resident" &&
            action.operation.kind === "compliance" &&
            !forms.some((form) => form.id === action.id),
        )
      : [];
  const visible = forms.filter(
    (form) => filter === "All" || complianceStatus(form.status) === filter,
  );
  const months = [
    ...new Set(visible.map((form) => form.collection_date?.slice(0, 7) || "Not recorded")),
  ]
    .sort()
    .reverse();
  async function retry(id: string) {
    try {
      retryActions(userId, [id]);
      await refreshRole();
      setSyncError("");
    } catch {
      setSyncError(
        "Could not start synchronization. Your saved declarations remain on this phone.",
      );
    }
  }
  return (
    <View style={styles.section}>
      <SectionTitle appearance="light">
        {focusedForm
          ? "Collection Form"
          : historyOnly
            ? "Verified Collection Forms"
            : "Self-Compliance History"}
      </SectionTitle>
      <Text style={styles.help}>
        Verification, collection and measured weight are separate events. Only recorded information
        appears here.
      </Text>
      {!focusedForm && (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filters}
        >
          {(historyOnly
            ? ["All", "Verified"]
            : ["All", "Awaiting Review", "Verified", "Needs Correction", "Waiting to Sync"]
          ).map((label) => (
            <ChoiceChip
              key={label}
              label={label}
              selected={filter === label}
              onPress={() => setFilter(label)}
              appearance="light"
              minTouchHeight={48}
            />
          ))}
        </ScrollView>
      )}
      {!!syncError && (
        <Text accessibilityRole="alert" style={styles.error}>
          {syncError}
        </Text>
      )}
      {(filter === "All" || filter === "Waiting to Sync") &&
        saved.map((action) => {
          if (action.operation.kind !== "compliance") return null;
          const input = action.operation.input;
          const syncing = actionIsSyncing(action.id);
          return (
            <EcoCard key={action.id} appearance="light">
              <Text style={styles.title}>{friendlyCollectionDate(input.date)}</Text>
              <Text style={styles.help}>
                Saved on This Device · {exactNoticeTime(Date.parse(action.createdAt))}
              </Text>
              <Text style={styles.status}>
                {syncing
                  ? "Syncing"
                  : action.status === "failed"
                    ? "Sync Failed"
                    : "Waiting to Sync"}
              </Text>
              <Text style={styles.help}>
                Not yet confirmed by Supabase. {input.address} · {action.zone || zone}
              </Text>
              <Text style={styles.help}>{wasteCategoryLabels(input.wasteTypes)}</Text>
              {expanded === action.id && (
                <>
                  <Text style={styles.help}>{declarationText(input.remarks)}</Text>
                  {action.error && (
                    <Text accessibilityRole="alert" style={styles.error}>
                      {action.error}
                    </Text>
                  )}
                </>
              )}
              <View style={styles.actions}>
                <PrimaryButton
                  label={action.error ? "View Error" : "View Saved Declaration"}
                  secondary
                  appearance="light"
                  onPress={() => setExpanded(expanded === action.id ? "" : action.id)}
                />
                <PrimaryButton
                  label="Retry Now"
                  appearance="light"
                  secondary
                  disabled={!!checking || syncing}
                  onPress={() => retry(action.id)}
                />
                <PrimaryButton
                  label="Remove Saved Submission"
                  appearance="light"
                  secondary
                  disabled={syncing}
                  onPress={() =>
                    Alert.alert(
                      "Remove Saved Submission?",
                      "This removes the local declaration only. Any record already received by Supabase stays there.",
                      [
                        { text: "Cancel", style: "cancel" },
                        {
                          text: "Remove",
                          style: "destructive",
                          onPress: () => discardSavedAction(userId, action.id),
                        },
                      ],
                    )
                  }
                />
              </View>
            </EcoCard>
          );
        })}
      {months.map((month) => (
        <View key={month} style={styles.section}>
          {!focusedForm && (
            <Text style={styles.month}>
              {month === "Not recorded"
                ? "Collection month not recorded"
                : new Date(`${month}-01T12:00:00Z`).toLocaleDateString("en-PH", {
                    month: "long",
                    year: "numeric",
                    timeZone: "Asia/Manila",
                  })}
            </Text>
          )}
          {visible
            .filter((form) => (form.collection_date?.slice(0, 7) || "Not recorded") === month)
            .map((form) => {
              const open = expanded === form.id;
              const schedule = schedules.find((item) => item.id === form.schedule_id);
              const weight = weights[form.id];
              return (
                <EcoCard key={form.id} appearance="light">
                  <Text style={styles.title}>{friendlyCollectionDate(form.collection_date)}</Text>
                  <Text style={styles.help}>
                    Submitted:{" "}
                    {form.created_at
                      ? exactNoticeTime(Date.parse(form.created_at))
                      : "Time not recorded"}
                  </Text>
                  <Text style={styles.help}>
                    Zone: {form.collection_zone || schedule?.zone || "Not recorded"}
                  </Text>
                  <Text style={styles.help}>{wasteCategoryLabels(form.waste_types || [])}</Text>
                  <View style={styles.badge}>
                    <ProfileIcon
                      name={
                        form.status === "Rejected"
                          ? "warning"
                          : form.status === "Verified"
                            ? "leaf"
                            : "history"
                      }
                      size={18}
                      color={
                        form.status === "Rejected" ? residentColors.danger : residentColors.green
                      }
                    />
                    <Text style={[styles.status, form.status === "Rejected" && styles.error]}>
                      {complianceStatus(form.status)}
                    </Text>
                  </View>
                  {!!(form.reviewed_at || form.updated_at) && (
                    <Text style={styles.help}>
                      Last update:{" "}
                      {exactNoticeTime(Date.parse(form.reviewed_at || form.updated_at || ""))}
                    </Text>
                  )}
                  {weight != null && Number.isFinite(weight) && (
                    <Text style={styles.status}>Officially recorded: {weight.toFixed(2)} kg</Text>
                  )}
                  {!!form.review_comment && (
                    <View style={styles.feedback}>
                      <Text style={styles.title}>
                        {form.status === "Rejected" ? "Action Needed" : "Reviewer feedback"}
                      </Text>
                      <Text style={styles.help}>{form.review_comment}</Text>
                    </View>
                  )}
                  {!focusedForm && (
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={`View Declaration: ${form.id}`}
                      accessibilityState={{ expanded: open }}
                      onPress={() => setExpanded(open ? "" : form.id)}
                      style={styles.link}
                    >
                      <Text style={styles.status}>
                        {open ? "Hide Declaration" : "View Declaration"}
                      </Text>
                    </Pressable>
                  )}
                  {open && (
                    <View style={styles.section}>
                      <Text style={styles.help}>Reference: {form.id}</Text>
                      <Text style={styles.help}>
                        Household: {form.household_address || "Not recorded"}
                      </Text>
                      <Text style={styles.help}>
                        Schedule:{" "}
                        {form.schedule_id ||
                          "Different Collection Date — no official schedule selected"}
                      </Text>
                      {!!form.remarks && (
                        <Text style={styles.help}>{declarationText(form.remarks)}</Text>
                      )}
                      <Text style={styles.help}>
                        Readiness:{" "}
                        {form.ready_for_pickup === true ? "Declared ready" : "Not recorded"}
                      </Text>
                      <Text style={styles.title}>Recorded progress</Text>
                      {complianceEvents(form, weight).map((event, index) => (
                        <Text key={index} style={styles.help}>
                          {event.label}
                          {event.at
                            ? ` · ${exactNoticeTime(Date.parse(event.at))}`
                            : " · time not recorded"}
                        </Text>
                      ))}
                      <Text style={styles.help}>
                        {schedule?.status === "Completed" &&
                        collectionDate(schedule) === form.collection_date
                          ? "The assigned schedule is marked Completed. An individual household pickup outcome is not separately tracked."
                          : "Individual household collection completion is not separately tracked."}
                      </Text>
                      {form.status === "Rejected" && (
                        <>
                          <Text style={styles.help}>
                            Contact the barangay about corrections. Another declaration for the same
                            collection date is restricted.
                          </Text>
                          <PrimaryButton
                            label="View Segregation Guide"
                            secondary
                            appearance="light"
                            onPress={onGuide}
                          />
                          <PrimaryButton
                            label="Contact Barangay"
                            secondary
                            appearance="light"
                            onPress={contactBarangay}
                          />
                        </>
                      )}
                    </View>
                  )}
                </EcoCard>
              );
            })}
        </View>
      ))}
      {!visible.length && !((filter === "All" || filter === "Waiting to Sync") && saved.length) && (
        <EmptyState
          appearance="light"
          text={
            historyOnly
              ? "No verified Collection Forms yet."
              : `No declarations in ${filter.toLowerCase()}.`
          }
        />
      )}
    </View>
  );
}
function createStyles({ residentColors }: AppTheme) {
  return StyleSheet.create({
    section: { gap: 12 },
    title: { color: residentColors.ink, fontSize: 14, fontWeight: "800" },
    help: { color: residentColors.muted, fontSize: 12, lineHeight: 20, marginTop: 4 },
    filters: { gap: 4 },
    month: { color: residentColors.muted, fontSize: 13, fontWeight: "700" },
    status: { color: residentColors.green, fontSize: 12, fontWeight: "700" },
    badge: { flexDirection: "row", alignItems: "center", gap: 8, marginVertical: 8 },
    error: { color: residentColors.danger, fontSize: 12, lineHeight: 20 },
    feedback: {
      borderLeftWidth: 2,
      borderColor: residentColors.danger,
      paddingLeft: 12,
      marginVertical: 8,
    },
    actions: { gap: 8, marginTop: 12 },
    link: { minHeight: 48, justifyContent: "center" },
  });
}
