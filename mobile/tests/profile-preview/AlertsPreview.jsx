import React, { useState } from "react";
import { NotificationsScreen } from "../../src/components/NotificationsScreen";
import { NoticeRecordModal } from "../../src/components/NoticeRecordModal";
import {
  residentNotices,
  collectorNotices,
  philippineDateKey,
} from "../../src/shared/notifications";
import { useNoticePreferences } from "../../src/shared/useNoticePreferences";
import { useAuth } from "./fixtures";

const now = Date.now();
const stamp = (days) => new Date(now - days * 86400000).toISOString();
const report = {
  id: "report-fixture",
  title: "Riverside dumping",
  status: "Complied / Resolved",
  location: "Zone 2 riverside",
  created_at: stamp(7),
  severity: "High",
  official_notes: "Waste removed and site cleaned.",
  reviewed_at: stamp(0),
  has_hazardous_history: true,
  history: [
    {
      id: "resolved",
      status: "Complied / Resolved",
      notes: "Waste removed and site cleaned.",
      changed_at: stamp(0),
      reviewer_id: "official",
    },
    {
      id: "hazard",
      status: "Hazardous",
      notes: "Chemical containers need specialist handling.",
      changed_at: stamp(1),
      reviewer_id: "official",
    },
  ],
};
const form = {
  id: "form-fixture",
  status: "Verified",
  created_at: stamp(7),
  reviewed_at: stamp(0),
  collection_date: philippineDateKey(now),
  collection_zone: "Zone 2",
  household_address: "Zone 2 home",
  waste_types: ["Recyclable"],
  review_comment: "Sorted correctly.",
};
const schedule = {
  id: "schedule-fixture",
  zone: "Zone 2",
  status: "Scheduled",
  waste_type: "Recyclable",
  notes: JSON.stringify({ collection_date: philippineDateKey(now) }),
  start_time: "08:00",
  end_time: "10:00",
  created_at: stamp(0),
};
const announcement = {
  id: "announcement-fixture",
  title: "Barangay cleanup",
  body:
    "Meet at the barangay hall. " +
    "Bring reusable gloves. ".repeat(20) +
    "End of complete announcement.",
  status: "Published",
  audience: "All",
  created_at: stamp(9),
};
const data = {
  reports: [report],
  forms: [form],
  schedules: [schedule],
  announcements: [announcement],
  formWeights: {},
};

export function AlertsPreview() {
  const { offline } = useAuth();
  const role =
    new URLSearchParams(location.search).get("role") === "collector" ? "collector" : "resident";
  const preferences = useNoticePreferences(`alerts-fixture-${role}`);
  const [item, setItem] = useState(null);
  const [target, setTarget] = useState(null);
  const [error, setError] = useState("");
  const notices = (
    role === "resident"
      ? residentNotices(data)
      : collectorNotices(data.schedules, data.announcements, [{ ...form, status: "Under Review" }])
  ).filter((notice) => !preferences.removedIds.has(notice.id));
  window.profileFixture.alertPreferences = {
    read: [...preferences.readIds],
    dismissed: [...preferences.removedIds],
  };
  return (
    <>
      <NotificationsScreen
        notices={notices}
        readIds={preferences.readIds}
        onReadAll={() => preferences.markRead(notices.map((notice) => notice.id))}
        onRead={(id) => preferences.markRead([id])}
        onRemove={preferences.removeNotice}
        onRestore={preferences.restoreNotices}
        dismissedCount={preferences.removedIds.size}
        role={role}
        offline={offline}
        error={error}
        onBack={() => {}}
        onRefresh={async () => {}}
        onOpen={async (notice) => {
          if (window.profileFixture.openFailure) {
            setError("This item is no longer available.");
            return false;
          }
          const record = { report, form, collection: schedule, announcement }[notice.type];
          setTarget(notice.destination);
          setItem({ type: notice.type, record });
          return true;
        }}
      />
      {item && (
        <NoticeRecordModal
          item={item}
          target={target}
          onClose={() => setItem(null)}
          onRefresh={async () => {}}
        />
      )}
    </>
  );
}
