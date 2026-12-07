import type { ReactNode } from "react";
import { Modal, ScrollView, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import type { NoticeRecord } from "../services/noticeRecords";
import type { PreparedForm } from "../services/collector";
import type { NoticeTarget } from "../shared/notifications";
import { ReportHistoryScreen } from "../resident/ReportHistoryScreen";
import { ComplianceScreen } from "../resident/ComplianceScreen";
import { ScheduleScreen } from "../resident/ScheduleScreen";
import { ResidentBackdrop } from "./ResidentGlass";
import { AnnouncementCard } from "./AnnouncementCard";
import { ScreenHeading } from "./EcoUi";

export function NoticeRecordModal({
  item,
  target,
  onClose,
  onRefresh,
  renderCollectorForm,
  formWeights = {},
  onSchedule,
  onReport,
}: {
  item: NoticeRecord;
  target: NoticeTarget | null;
  onClose: () => void;
  onRefresh: () => Promise<void>;
  renderCollectorForm?: (form: PreparedForm) => ReactNode;
  formWeights?: Record<string, number>;
  onSchedule?: () => void;
  onReport?: () => void;
}) {
  return (
    <Modal visible animationType="none" onRequestClose={onClose}>
      <ResidentBackdrop>
        <SafeAreaView style={{ flex: 1 }}>
          <View style={{ flex: 1, width: "100%", maxWidth: 600, alignSelf: "center" }}>
            {item.type === "report" ? (
              <ReportHistoryScreen
                key={item.record.id}
                reports={[item.record]}
                initialExpandedId={item.record.id}
                onBack={onClose}
                onRefresh={onRefresh}
                refreshing={false}
                error=""
              />
            ) : item.type === "collection" ? (
              <ScheduleScreen
                key={item.record.id}
                schedules={[item.record]}
                zone={item.record.zone}
                initialDate={target?.occurrenceDate}
                onBack={onClose}
                onRefresh={onRefresh}
                refreshing={false}
              />
            ) : item.type === "form" && !renderCollectorForm ? (
              <ComplianceScreen
                userId=""
                schedules={[]}
                forms={[
                  {
                    ...item.record,
                    waste_types: item.record.waste_types || [],
                    status: item.record.status || "Under Review",
                  },
                ]}
                weights={formWeights}
                onSchedule={onSchedule}
                onReport={onReport}
                historyOnly
                focusedForm
                onBack={onClose}
                onRefresh={onRefresh}
                onSubmitted={onRefresh}
                refreshing={false}
              />
            ) : (
              <>
                <ScreenHeading
                  title={item.type === "announcement" ? "Announcement" : "Review Form"}
                  onBack={onClose}
                  appearance="light"
                  backTargetSize={48}
                />
                <ScrollView contentContainerStyle={{ padding: 16, paddingBottom: 32 }}>
                  {item.type === "announcement" ? (
                    <AnnouncementCard
                      announcement={item.record}
                      initiallyExpanded
                      appearance="light"
                    />
                  ) : item.type === "form" ? (
                    renderCollectorForm?.(item.record as PreparedForm)
                  ) : null}
                </ScrollView>
              </>
            )}
          </View>
        </SafeAreaView>
      </ResidentBackdrop>
    </Modal>
  );
}
