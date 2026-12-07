import { useRef, useState } from "react";
import { Modal, RefreshControl, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useAuth } from "../auth/AuthProvider";
import { useThemedStyles } from "../appearance/useTheme";
import { ChoiceChip, ScreenHeading } from "../components/EcoUi";
import { ResidentBackdrop } from "../components/ResidentGlass";
import type { ComplianceForm, ResidentData } from "../services/resident";
import type { Schedule } from "../shared/schedule";
import { ComplianceDeclaration } from "./ComplianceDeclaration";
import { ComplianceHistory } from "./ComplianceHistory";
import { AwarenessScreen } from "./AwarenessScreen";

export function ComplianceScreen({
  userId,
  schedules,
  forms,
  weights,
  onBack,
  onSubmitted,
  onRefresh,
  refreshing,
  historyOnly = false,
  focusedForm = false,
  household,
  profilePurok,
  onSchedule,
  onReport,
}: {
  userId: string;
  schedules: Schedule[];
  forms: ComplianceForm[];
  weights: Record<string, number>;
  onBack: () => void;
  onSubmitted: () => Promise<void>;
  onRefresh: () => Promise<void>;
  refreshing: boolean;
  historyOnly?: boolean;
  focusedForm?: boolean;
  household?: ResidentData["household"];
  profilePurok?: string | null;
  onSchedule?: () => void;
  onReport?: () => void;
}) {
  const { colors } = useThemedStyles(() => ({}));
  const { profile } = useAuth();
  const [tab, setTab] = useState("Declare");
  const [guide, setGuide] = useState(false);
  const scroll = useRef<ScrollView>(null);
  const previousAddress =
    forms.find((form) => !!form.household_address?.trim())?.household_address || "";
  return (
    <View style={styles.page}>
      <ScreenHeading
        title={
          focusedForm
            ? "Declaration Details"
            : historyOnly
              ? "Approved Collection Forms"
              : "Self-Compliance"
        }
        onBack={onBack}
        appearance="light"
        backTargetSize={48}
      />
      {!historyOnly && (
        <View style={styles.tabs}>
          {["Declare", "History"].map((label) => (
            <ChoiceChip
              key={label}
              label={label}
              selected={tab === label}
              minTouchHeight={48}
              appearance="light"
              onPress={() => {
                setTab(label);
                scroll.current?.scrollTo({ y: 0, animated: false });
              }}
            />
          ))}
        </View>
      )}
      <ScrollView
        ref={scroll}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => void onRefresh()}
            colors={[colors.green]}
          />
        }
      >
        {!historyOnly && (
          <View style={tab !== "Declare" && styles.hidden}>
            <ComplianceDeclaration
              userId={userId}
              zone={profile?.zone || ""}
              purok={profilePurok || household?.purok}
              savedAddress={household?.address || previousAddress}
              addressSource={
                household?.address
                  ? "Pre-filled from your saved Supabase household."
                  : "Pre-filled from your latest declaration."
              }
              schedules={schedules}
              forms={forms}
              onSubmitted={onSubmitted}
              onGuide={() => setGuide(true)}
              onInvalid={() => scroll.current?.scrollTo({ y: 0, animated: false })}
            />
          </View>
        )}
        {(historyOnly || tab === "History") && (
          <ComplianceHistory
            userId={userId}
            zone={profile?.zone || ""}
            forms={forms}
            weights={weights}
            schedules={schedules}
            historyOnly={historyOnly}
            focusedForm={focusedForm}
            onGuide={() => setGuide(true)}
          />
        )}
      </ScrollView>
      <Modal visible={guide} animationType="none" onRequestClose={() => setGuide(false)}>
        <ResidentBackdrop>
          <SafeAreaView style={styles.page}>
            <AwarenessScreen
              onBack={() => setGuide(false)}
              onCompliance={() => {
                setGuide(false);
                setTab("Declare");
              }}
              onSchedule={() => {
                setGuide(false);
                if (onSchedule) onSchedule();
                else {
                  setTab("Declare");
                  scroll.current?.scrollTo({ y: 0, animated: false });
                }
              }}
              onReport={
                onReport
                  ? () => {
                      setGuide(false);
                      onReport();
                    }
                  : undefined
              }
            />
          </SafeAreaView>
        </ResidentBackdrop>
      </Modal>
    </View>
  );
}
const styles = StyleSheet.create({
  page: { flex: 1 },
  tabs: { flexDirection: "row", paddingHorizontal: 16, gap: 8 },
  content: { padding: 16, paddingBottom: 35, width: "100%", maxWidth: 640, alignSelf: "center" },
  hidden: { display: "none" },
});
