import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Pressable, StyleSheet, Text, TextInput, View } from "react-native";
import { ChoiceChip, EmptyState, PrimaryButton } from "../components/EcoUi";
import { useThemedStyles } from "../appearance/useTheme";
import type { AppTheme } from "../theme";
import { saveComplianceForm } from "../offline/actions";
import {
  actionIsSyncing,
  offlineRevision,
  pendingActions,
  subscribeOffline,
} from "../offline/store";
import { nextCollectionDates, type ComplianceForm } from "../services/resident";
import { displayTime, type Schedule } from "../shared/schedule";
import { barangayToday } from "../shared/complianceDate";
import { collectionPolicyDetails, collectionPolicyTitle } from "../shared/collectionPolicy";
import {
  declarationErrors,
  complianceStatus,
  friendlyCollectionDate,
  wasteCategoryLabels,
} from "../shared/compliancePresentation";
import {
  declarationRemarks,
  declarationText,
  type WasteCategoryCode,
  type WasteSelections,
  type WasteOtherDescriptions,
  type WasteItemQuantities,
} from "../shared/wasteDeclaration";
import { CollectionDatePicker } from "./CollectionDatePicker";
import { WasteDeclarationPicker } from "./WasteDeclarationPicker";

export function ComplianceDeclaration({
  userId,
  zone,
  purok,
  savedAddress,
  addressSource,
  schedules,
  forms,
  onSubmitted,
  onGuide,
  onInvalid,
}: {
  userId: string;
  zone: string;
  purok?: string | null;
  savedAddress: string;
  addressSource: string;
  schedules: Schedule[];
  forms: ComplianceForm[];
  onSubmitted: () => Promise<void>;
  onGuide: () => void;
  onInvalid: () => void;
}) {
  const { styles } = useThemedStyles(createStyles);
  useSyncExternalStore(subscribeOffline, offlineRevision, offlineRevision);
  const [step, setStep] = useState(1);
  const [address, setAddress] = useState(savedAddress);
  const touchedAddress = useRef(false);
  useEffect(() => {
    if (!touchedAddress.current) setAddress(savedAddress);
  }, [savedAddress]);
  const [selected, setSelected] = useState<{ date: string; schedule: Schedule } | null>(null);
  const [schedulePage, setSchedulePage] = useState(0);
  const [manual, setManual] = useState(false);
  const [date, setDate] = useState(barangayToday);
  const [categories, setCategories] = useState<WasteCategoryCode[]>([]);
  const [selections, setSelections] = useState<WasteSelections>({});
  const [others, setOthers] = useState<WasteOtherDescriptions>({});
  const [quantities, setQuantities] = useState<WasteItemQuantities>({});
  const [remarks, setRemarks] = useState("");
  const [ready, setReady] = useState(false);
  const [confirmed, setConfirmed] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  const [receipt, setReceipt] = useState<{ id: string; queued: boolean } | null>(null);
  const [refreshError, setRefreshError] = useState("");
  const dates = useMemo(
    () =>
      nextCollectionDates(
        schedules.filter((schedule) => schedule.status === "Scheduled"),
        new Date(),
        45,
      ),
    [schedules],
  );
  const collectionDate = manual ? date : selected?.date || "";
  const pageCount = Math.ceil(dates.length / 3);
  const currentPage = Math.min(schedulePage, Math.max(0, pageCount - 1));
  const visibleDates = dates.slice(currentPage * 3, currentPage * 3 + 3);
  const selectedSchedule = selected
    ? schedules.find((schedule) => schedule.id === selected.schedule.id)
    : null;
  const draft = {
    date: collectionDate,
    scheduled: !manual,
    hasSchedule:
      !!selected &&
      dates.some(
        (item) => item.schedule.id === selected.schedule.id && item.date === selected.date,
      ),
    address,
    categories,
    selections,
    others,
    quantities,
    ready,
    confirmed,
  };
  function check(at: number) {
    const found = declarationErrors(draft, at);
    if (Object.keys(found).length) {
      setStep(at);
      setErrors(found);
      onInvalid();
      return false;
    }
    return true;
  }
  function next() {
    if (check(step)) {
      setErrors({});
      setStep(step + 1);
      onInvalid();
    }
  }
  async function submit() {
    if (submitting.current) return;
    for (let at = 1; at <= 4; at++) if (!check(at)) return;
    submitting.current = true;
    setBusy(true);
    setErrors({});
    try {
      const result = await saveComplianceForm({
        userId,
        address,
        scheduleId: manual ? null : selected?.schedule.id || null,
        date: collectionDate,
        wasteTypes: categories,
        remarks: declarationRemarks(categories, selections, remarks, others, quantities),
        ready,
      });
      setReceipt(result);
      try {
        await onSubmitted();
      } catch {
        setRefreshError("Your save is confirmed, but history could not refresh. Pull to refresh.");
      }
    } catch (cause) {
      setErrors({
        submit:
          cause instanceof Error
            ? cause.message
            : "Could not submit. Your declaration is preserved; check Saved actions before retrying.",
      });
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const error = (field: string) =>
    errors[field] ? (
      <Text accessibilityRole="alert" style={styles.error}>
        {errors[field]}
      </Text>
    ) : null;
  const summary = () => (
    <View style={styles.summary}>
      <Text style={styles.title}>{friendlyCollectionDate(collectionDate)}</Text>
      <Text style={styles.help}>
        {manual
          ? "Different Collection Date — no official schedule selected"
          : `Official schedule: ${selected?.schedule.id || "Not selected"}`}
      </Text>
      {!manual && selectedSchedule && (
        <Text style={styles.help}>
          {displayTime(selectedSchedule)} · {wasteCategoryLabels([selectedSchedule.waste_type])} ·{" "}
          {selectedSchedule.status}
        </Text>
      )}
      <Text style={styles.help}>Household: {address}</Text>
      <Text style={styles.help}>
        Assigned zone: {zone}
        {purok ? ` · Purok: ${purok}` : ""}
      </Text>
      <Text style={styles.help}>Categories: {wasteCategoryLabels(categories)}</Text>
      <Text style={styles.help}>
        {declarationText(declarationRemarks(categories, selections, remarks, others, quantities))}
      </Text>
      <Text style={styles.help}>
        Readiness: {ready ? "Segregated and ready for collection" : "Not confirmed"}
      </Text>
    </View>
  );
  if (receipt) {
    const currentForm = forms.find((form) => form.id === receipt.id);
    const received = !receipt.queued || !!currentForm;
    const pending = pendingActions(userId).find((action) => action.id === receipt.id);
    const localState = actionIsSyncing(receipt.id)
      ? "Syncing"
      : pending?.status === "failed"
        ? "Sync Failed"
        : "Waiting to Sync";
    return (
      <View style={styles.section}>
        <Text style={styles.title}>
          {received
            ? "Declaration Submitted"
            : pending
              ? "Saved on This Device"
              : "Check Submission Status"}
        </Text>
        <Text style={styles.help}>
          {received
            ? currentForm && currentForm.status !== "Under Review"
              ? `Your declaration has been received. Current status: ${complianceStatus(currentForm.status)}.`
              : "Your Self-Compliance declaration has been received and is awaiting review."
            : pending
              ? `${localState}. The barangay has not yet confirmed receipt. Keep the app open after reconnecting; review progress and errors in history or Saved actions.`
              : "This item is no longer in the saved queue. Refresh history to confirm whether it reached the barangay."}
        </Text>
        {!received && !!pending?.error && (
          <Text accessibilityRole="alert" style={styles.error}>
            {pending.error}
          </Text>
        )}
        {summary()}
        {!!refreshError && (
          <Text accessibilityRole="alert" style={styles.error}>
            {refreshError}
          </Text>
        )}
        <PrimaryButton
          label="New Declaration"
          appearance="light"
          secondary
          onPress={() => {
            setReceipt(null);
            setStep(1);
            setSelected(null);
            setSchedulePage(0);
            setCategories([]);
            setSelections({});
            setOthers({});
            setRemarks("");
            setReady(false);
            setConfirmed(false);
            setRefreshError("");
          }}
        />
      </View>
    );
  }
  return (
    <View style={styles.section}>
      <Text accessibilityRole="header" style={styles.title}>
        {collectionPolicyTitle}
      </Text>
      <Text style={styles.help}>{collectionPolicyDetails}</Text>
      <Text style={styles.help}>
        Declare your segregated household waste before your scheduled collection. A declaration does
        not guarantee immediate collection.
      </Text>
      <View style={styles.progress} accessibilityLabel={`Step ${step} of 4`}>
        <Text style={styles.title}>Step {step} of 4</Text>
        <Text style={styles.help}>
          {
            ["Collection", "Household Information", "Waste Declaration", "Review & Submit"][
              step - 1
            ]
          }
        </Text>
      </View>
      {step === 1 && (
        <>
          <View style={styles.row}>
            <ChoiceChip
              label="Official Collection Schedule"
              selected={!manual}
              onPress={() => {
                setManual(false);
                setErrors({});
              }}
              appearance="light"
              minTouchHeight={48}
            />
            <ChoiceChip
              label="Different Collection Date"
              selected={manual}
              onPress={() => {
                setManual(true);
                setErrors({});
              }}
              appearance="light"
              minTouchHeight={48}
            />
          </View>
          {manual ? (
            <>
              <Text style={styles.help}>
                Select today or a future date. This is a declaration date, not a new official
                schedule or confirmed pickup.
              </Text>
              <CollectionDatePicker value={date} onChange={setDate} />
            </>
          ) : dates.length ? (
            <>
              {visibleDates.map((item) => (
                <Pressable
                  key={`${item.date}-${item.schedule.id}`}
                  accessibilityRole="radio"
                  accessibilityLabel={`${friendlyCollectionDate(item.date)}, ${item.schedule.zone}, ${item.schedule.waste_type}, ${displayTime(item.schedule)}`}
                  accessibilityState={{
                    selected:
                      selected?.date === item.date && selected.schedule.id === item.schedule.id,
                  }}
                  onPress={() => {
                    setSelected(item);
                    setErrors({});
                  }}
                  style={[
                    styles.schedule,
                    selected?.date === item.date &&
                      selected.schedule.id === item.schedule.id &&
                      styles.selected,
                  ]}
                >
                  <Text style={styles.title}>{friendlyCollectionDate(item.date)}</Text>
                  <Text style={styles.help}>
                    {item.schedule.zone} · {wasteCategoryLabels([item.schedule.waste_type])}
                  </Text>
                  <Text style={styles.help}>
                    {displayTime(item.schedule)} · {item.schedule.status}
                  </Text>
                </Pressable>
              ))}
              {pageCount > 1 && (
                <>
                  <Text style={styles.help}>
                    Showing {currentPage * 3 + 1}–{Math.min(currentPage * 3 + 3, dates.length)} of{" "}
                    {dates.length} collections
                  </Text>
                  <View style={styles.row}>
                    <PrimaryButton
                      label="Earlier dates"
                      secondary
                      appearance="light"
                      disabled={currentPage === 0}
                      onPress={() => setSchedulePage(currentPage - 1)}
                    />
                    <PrimaryButton
                      label="Later dates"
                      secondary
                      appearance="light"
                      disabled={currentPage === pageCount - 1}
                      onPress={() => setSchedulePage(currentPage + 1)}
                    />
                  </View>
                </>
              )}
              {!!selected &&
                !visibleDates.some(
                  (item) =>
                    item.date === selected.date && item.schedule.id === selected.schedule.id,
                ) && (
                  <Text style={styles.help}>
                    Selected collection: {friendlyCollectionDate(selected.date)} ·{" "}
                    {displayTime(selected.schedule)}
                  </Text>
                )}
            </>
          ) : (
            <EmptyState
              appearance="light"
              text="No upcoming official collection is available. Different Collection Date remains available for authorized review."
            />
          )}
          {error("date")}
        </>
      )}
      {step === 2 && (
        <>
          <Text style={styles.label}>Household Address</Text>
          <TextInput
            accessibilityLabel="Household Address"
            value={address}
            onChangeText={(value) => {
              touchedAddress.current = true;
              setAddress(value);
            }}
            placeholder="House number, street and additional directions"
            maxLength={120}
            placeholderTextColor={styles.help.color}
            style={[styles.input, !!errors.address && styles.invalid]}
          />
          {error("address")}
          <Text style={styles.help}>
            {savedAddress
              ? `${addressSource} Edits apply to this declaration only.`
              : "No saved household address is available. Enter your address for this declaration; your profile will not be changed."}
          </Text>
          <Text style={styles.label}>Assigned Zone (read-only)</Text>
          <Text style={styles.title}>{zone || "Zone not available"}</Text>
          {!!purok && <Text style={styles.help}>Purok: {purok}</Text>}
        </>
      )}
      {step === 3 && (
        <>
          <WasteDeclarationPicker
            categories={categories}
            selections={selections}
            otherDescriptions={others}
            onCategoriesChange={setCategories}
            onSelectionsChange={setSelections}
            onOtherDescriptionsChange={setOthers}
            quantities={quantities}
            onQuantitiesChange={setQuantities}
            errors={errors}
          />
          {error("waste")}
          {categories.includes("Spec") && (
            <View style={styles.warning}>
              <Text style={styles.help}>
                Special waste may require separate handling. Do not mix batteries, chemicals,
                medicines, or electronic waste with ordinary collection unless authorized by the
                barangay.
              </Text>
              <PrimaryButton
                label="View Segregation Guide"
                secondary
                appearance="light"
                onPress={onGuide}
              />
            </View>
          )}
          <Text style={styles.label}>Additional Remarks (Optional)</Text>
          <TextInput
            accessibilityLabel="Additional Remarks"
            value={remarks}
            onChangeText={setRemarks}
            maxLength={500}
            multiline
            placeholderTextColor={styles.help.color}
            style={[styles.input, { minHeight: 90 }]}
          />
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel="Waste is segregated and ready"
            accessibilityState={{ checked: ready }}
            onPress={() => setReady(!ready)}
            style={styles.checkbox}
          >
            <Text style={styles.title}>{ready ? "✓" : "○"}</Text>
            <Text style={styles.checkText}>
              My household waste is segregated and ready for collection.
            </Text>
          </Pressable>
          {error("ready")}
        </>
      )}
      {step === 4 && (
        <>
          {summary()}
          <Pressable
            accessibilityRole="checkbox"
            accessibilityLabel="Confirm declaration accuracy"
            accessibilityState={{ checked: confirmed }}
            onPress={() => setConfirmed(!confirmed)}
            style={styles.checkbox}
          >
            <Text style={styles.title}>{confirmed ? "✓" : "○"}</Text>
            <Text style={styles.checkText}>
              I confirm that the information provided is accurate and that my declared waste is
              segregated and ready for collection.
            </Text>
          </Pressable>
          {error("confirmed")}
          {error("submit")}
        </>
      )}
      <View style={styles.row}>
        {step > 1 && (
          <PrimaryButton
            label={step === 4 ? "Edit Declaration" : "Previous"}
            secondary
            appearance="light"
            disabled={busy}
            onPress={() => {
              setStep(step === 4 ? 1 : step - 1);
              setConfirmed(false);
              setErrors({});
              onInvalid();
            }}
          />
        )}
        <PrimaryButton
          label={busy ? "Submitting..." : step === 4 ? "Submit Declaration" : "Continue"}
          appearance="light"
          disabled={busy}
          onPress={step === 4 ? submit : next}
        />
      </View>
    </View>
  );
}
function createStyles({ residentColors, residentGlass }: AppTheme) {
  return StyleSheet.create({
    section: { gap: 12 },
    progress: {
      ...residentGlass,
      borderRadius: 24,
      paddingHorizontal: 14,
      flexDirection: "row",
      flexWrap: "wrap",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 12,
      borderColor: residentColors.border,
      gap: 8,
    },
    title: { color: residentColors.ink, fontSize: 14, fontWeight: "800" },
    help: { color: residentColors.muted, fontSize: 12, lineHeight: 20 },
    label: { color: residentColors.ink, fontSize: 13, fontWeight: "700" },
    row: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    schedule: { ...residentGlass, borderRadius: 22, padding: 14, gap: 5, minHeight: 48 },
    selected: { borderColor: residentColors.green },
    input: {
      borderWidth: 1,
      borderColor: residentColors.border,
      backgroundColor: residentColors.surface,
      borderRadius: 20,
      padding: 12,
      minHeight: 48,
      color: residentColors.ink,
    },
    invalid: { borderColor: residentColors.danger },
    error: { color: residentColors.danger, fontSize: 12, lineHeight: 20 },
    checkbox: {
      flexDirection: "row",
      gap: 12,
      alignItems: "center",
      minHeight: 48,
      paddingVertical: 12,
    },
    checkText: { color: residentColors.ink, flex: 1, fontSize: 13, lineHeight: 20 },
    summary: { paddingVertical: 12, gap: 8 },
    warning: { gap: 8, borderLeftWidth: 2, borderColor: residentColors.warning, paddingLeft: 12 },
  });
}
