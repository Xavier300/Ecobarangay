import React, { useState } from "react";
import { createRoot } from "react-dom/client";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { Alert, Linking, View, Text } from "react-native";
import { ThemeProvider } from "../../src/appearance/ThemeProvider";
import { ResidentBackdrop } from "../../src/components/ResidentGlass";
import { ProfileScreen } from "../../src/resident/ProfileScreen";
import { ComplianceScreen } from "../../src/resident/ComplianceScreen";
import { AwarenessScreen } from "../../src/resident/AwarenessScreen";
import { FixtureProvider } from "./fixtures";
import { AlertsPreview } from "./AlertsPreview";
import { CompliancePreview } from "./CompliancePreview";
import { ScheduleScreen } from "../../src/resident/ScheduleScreen";
const scheduleFixture = [
  {
    id: "zone-one",
    zone: "Zone 1",
    waste_type: "Recyc",
    day_of_week: "Tue",
    time_start: "06:00:00",
    time_end: "08:00:00",
    status: "Scheduled",
    notes: '{"collection_date":"2026-10-13"}',
  },
  {
    id: "zone-two",
    zone: "Zone 2",
    waste_type: "Bio",
    day_of_week: "Tue",
    time_start: "09:00:00",
    time_end: "10:00:00",
    status: "Scheduled",
    notes: '{"collection_date":"2026-10-13"}',
  },
  {
    id: "next-date",
    zone: "Zone 2",
    waste_type: "Resid",
    day_of_week: "Wed",
    time_start: "11:00:00",
    time_end: "12:00:00",
    status: "Scheduled",
    notes: '{"collection_date":"2026-10-14"}',
  },
];
Linking.openURL = async (url) => {
  const fixture = window.profileFixture;
  fixture.calls.push({ operation: "link", url });
  if (fixture.linkError) throw new Error("Browser unavailable");
};
Alert.alert = (title, message, buttons) => {
  window.profileFixture.calls.push({ operation: "alert", title, message });
  window.profileFixture.alertButtons = buttons;
};
function App() {
  const [approved, setApproved] = useState(false);
  const route = (destination) =>
    window.profileFixture.calls.push({ operation: "navigate", destination });
  return (
    <ResidentBackdrop>
      <View style={{ flex: 1, paddingBottom: 76 }}>
        {new URLSearchParams(window.location.search).get("screen") === "schedule" ? (
          <ScheduleScreen
            schedules={
              new URLSearchParams(window.location.search).has("weekly")
                ? [
                    {
                      ...scheduleFixture[0],
                      id: "weekly",
                      day_of_week: "Tue",
                      notes: '{"start_date":"2026-10-01"}',
                    },
                    {
                      ...scheduleFixture[0],
                      id: "completed",
                      status: "Completed",
                      notes: '{"collection_date":"2026-10-06"}',
                    },
                    {
                      ...scheduleFixture[0],
                      id: "cancelled",
                      status: "Cancelled",
                      notes: '{"collection_date":"2026-10-20"}',
                    },
                  ]
                : scheduleFixture
            }
            zone="Zone 1"
            initialDate="2026-10-13"
            onBack={() => route("home")}
            onRefresh={async () => {}}
            refreshing={false}
          />
        ) : new URLSearchParams(window.location.search).get("screen") === "compliance" ? (
          <CompliancePreview />
        ) : new URLSearchParams(window.location.search).get("screen") === "alerts" ? (
          <AlertsPreview />
        ) : new URLSearchParams(window.location.search).get("screen") === "awareness" ? (
          <AwarenessScreen
            onBack={() => route("home")}
            onSchedule={() => route("schedule")}
            onCompliance={() => route("compliance")}
            onReport={() => route("report")}
          />
        ) : approved ? (
          <ComplianceScreen
            historyOnly
            userId="resident"
            forms={[
              {
                id: "verified",
                status: "Verified",
                collection_date: "2026-10-09",
                household_address: "Zone 2",
                waste_types: ["Recyclable"],
              },
            ]}
            schedules={[]}
            weights={{ verified: 5 }}
            onBack={() => setApproved(false)}
            onSubmitted={async () => {}}
            onRefresh={async () => {}}
            refreshing={false}
          />
        ) : (
          <ProfileScreen
            onBack={() => route("home")}
            reportCount={3}
            formCount={2}
            approvedFormCount={1}
            onReports={() => route("reports")}
            onCompliance={() => route("forms")}
            onNotifications={() => route("alerts")}
            onApproved={() => {
              route("approved");
              setApproved(true);
            }}
          />
        )}
        <View
          style={{
            position: "absolute",
            bottom: 0,
            left: 0,
            right: 0,
            height: 76,
            backgroundColor: "#0b3520",
            justifyContent: "center",
            alignItems: "center",
          }}
        >
          <Text style={{ color: "white" }}>Existing floating navigation clearance</Text>
        </View>
      </View>
    </ResidentBackdrop>
  );
}
createRoot(document.getElementById("root")).render(
  <SafeAreaProvider
    initialMetrics={{
      insets: { top: 0, left: 0, right: 0, bottom: 0 },
      frame: { x: 0, y: 0, width: 390, height: 844 },
    }}
  >
    <ThemeProvider>
      <FixtureProvider>
        <App />
      </FixtureProvider>
    </ThemeProvider>
  </SafeAreaProvider>,
);
