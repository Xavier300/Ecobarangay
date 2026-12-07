import { occurrenceDates, addCalendarDays, manilaDateKey } from "../../src/shared/recurrence";
import { distinctResidentCollections } from "../../src/shared/zones";
import React, { createContext, useContext, useState } from "react";
import { addAction, removeAction, failAction, pendingActions } from "../../src/offline/store";
const Context = createContext(null);
export function FixtureProvider({ children }) {
  const [profile, setProfile] = useState({
    id: "resident",
    full_name: "Maria Santos",
    phone: "09123456789",
    zone: "Zone 2",
    avatar_url: null,
  });
  const [offline, setOffline] = useState(false);
  const [revision, setRevision] = useState(0);
  const fixture = (window.profileFixture ||= {
    calls: [],
    error: null,
    permission: true,
    canceled: false,
    photo: null,
  });
  fixture.setOffline = setOffline;
  fixture.setName = (value) => setProfile((old) => ({ ...old, full_name: value }));
  fixture.refresh = () => setRevision((value) => value + 1);
  fixture.failSavedDeclaration = () => {
    const declaration = pendingActions("resident").find(
      (action) => action.operation.kind === "compliance",
    );
    if (declaration)
      failAction("resident", declaration.id, "The collection date has already passed.");
  };
  const current = { ...profile, avatar_url: fixture.photo };
  fixture.profile = current;
  return (
    <Context.Provider
      value={{
        profile: current,
        session: offline ? null : { user: { id: "resident", email: "resident@example.test" } },
        user: { id: "resident", email: "resident@example.test" },
        offline,
        revision,
        refreshRole: async () => {
          if (fixture.pendingProfile) setProfile((old) => ({ ...old, ...fixture.pendingProfile }));
          fixture.refresh();
        },
        signOut: async () => fixture.calls.push({ operation: "signOut" }),
      }}
    >
      {children}
    </Context.Provider>
  );
}
export const useAuth = () => useContext(Context);
export const supabase = {
  from(table) {
    let values, filter;
    return {
      update(data) {
        values = data;
        return this;
      },
      eq(key, value) {
        filter = { key, value };
        return this;
      },
      select() {
        return this;
      },
      async maybeSingle() {
        const f = window.profileFixture;
        f.calls.push({ operation: "update", table, values, filter });
        if (f.error) return { error: { message: f.error }, data: null };
        f.pendingProfile = values;
        return { data: { id: "resident" }, error: null };
      },
    };
  },
};
export async function requestPasswordReset(email) {
  const f = window.profileFixture;
  f.calls.push({ operation: "reset", email });
  if (f.error) throw new Error(f.error);
}
export async function saveProfilePhoto(userId, asset, previous) {
  const f = window.profileFixture;
  f.calls.push({ operation: "upload", userId, asset, previous });
  if (f.error) throw new Error(f.error);
  f.photo = "resident/photo.jpg";
}
export async function removeProfilePhoto(userId, previous) {
  const f = window.profileFixture;
  f.calls.push({ operation: "removePhoto", userId, previous });
  if (f.error) throw new Error(f.error);
  f.photo = null;
}
export async function profilePhotoUrl() {
  return (
    "data:image/svg+xml," +
    encodeURIComponent(
      '<svg xmlns="http://www.w3.org/2000/svg" width="80" height="80"><rect fill="#56c982" width="80" height="80"/></svg>',
    )
  );
}
export const router = {
  push: (route) => window.profileFixture.calls.push({ operation: "route", route }),
};
export async function requestCameraPermissionsAsync() {
  return { granted: window.profileFixture.permission };
}
async function pick(source) {
  const f = window.profileFixture;
  f.calls.push({ operation: "picker", source });
  return { canceled: f.canceled, assets: [{ uri: "fixture.jpg", mimeType: "image/jpeg" }] };
}
export const launchCameraAsync = () => pick("camera");
export const launchImageLibraryAsync = () => pick("gallery");
export const setBackgroundColorAsync = async () => {};
export const StatusBar = () => null;
export const discardSavedAction = (userId, id) => removeAction(userId, id);
export const saveComplianceForm = async (input) => {
  const fixture = window.profileFixture;
  fixture.calls.push({ operation: "declaration", input });
  if (fixture.declarationError) throw new Error(fixture.declarationError);
  const id = `fixture-submitted-${fixture.calls.length}`;
  if (fixture.queued)
    addAction({
      id,
      userId: input.userId,
      role: "resident",
      zone: "Zone 2",
      status: "pending",
      createdAt: new Date().toISOString(),
      operation: { kind: "compliance", input },
    });
  return { queued: !!fixture.queued, id };
};
export const nextCollectionDates = (schedules, from = new Date(), days = 45, now = new Date()) => {
  const key = typeof from === "string" ? from : manilaDateKey(from);
  return distinctResidentCollections(
    schedules.flatMap((schedule) =>
      occurrenceDates(schedule, key, addCalendarDays(key, days - 1), now).map((date) => ({
        date,
        schedule,
      })),
    ),
  );
};
