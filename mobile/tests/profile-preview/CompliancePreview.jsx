import React from "react";
import { ComplianceScreen } from "../../src/resident/ComplianceScreen";
import { philippineDateKey } from "../../src/shared/notifications";
const now = Date.now();
const date = philippineDateKey(now + 2 * 86400000);
const stamp = new Date(now).toISOString();
const schedule = {
  id: "official-route",
  zone: "Zone 2",
  waste_type: "Recyclable",
  status: "Scheduled",
  notes: JSON.stringify({ collection_date: date }),
  time_start: "08:00",
  time_end: "10:00",
  day_of_week: "Sun",
};
const schedules = Array.from({ length: 8 }, (_, index) => ({
  ...schedule,
  id: index === 0 ? schedule.id : `later-route-${index}`,
  notes: JSON.stringify({ collection_date: philippineDateKey(now + (index + 2) * 86400000) }),
}));
const forms = [
  {
    id: "verified-form",
    status: "Verified",
    collection_date: date,
    household_address: "Old Address",
    collection_zone: "Zone 2",
    waste_types: ["Recyc"],
    ready_for_pickup: true,
    created_at: stamp,
    reviewed_at: stamp,
    review_comment: "Verified by official.",
  },
  {
    id: "rejected-form",
    status: "Rejected",
    collection_date: date,
    household_address: "Old Address",
    collection_zone: "Zone 2",
    waste_types: ["Bio"],
    created_at: stamp,
    reviewed_at: stamp,
    review_comment: "Please separate bottles from residual waste.",
  },
];
export function CompliancePreview() {
  return (
    <ComplianceScreen
      userId="resident"
      schedules={schedules}
      forms={forms}
      weights={{ "verified-form": 4.5 }}
      household={{ address: "123 Rizal Street", purok: "Purok 2" }}
      profilePurok="Purok 2"
      onBack={() => {}}
      onSubmitted={async () => {
        window.profileFixture.calls.push({ operation: "refreshDeclarations" });
        if (window.profileFixture.refreshFailure) throw new Error("Refresh failed");
      }}
      onRefresh={async () => {}}
      refreshing={false}
    />
  );
}
