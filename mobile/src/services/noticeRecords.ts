import { supabase } from "../supabase/client";
import { trustedRole } from "../auth/roles";
import type { Announcement, ComplianceForm, ResidentReport } from "./resident";
import type { PreparedForm } from "./collector";
import type { Schedule } from "../shared/schedule";
import type { NoticeTarget } from "../shared/notifications";
import { announcementVisibleToResident } from "./resident";
import { canonicalServiceZone } from "../shared/serviceAreas";

export type NoticeRecord =
  | { type: "report"; record: ResidentReport }
  | { type: "form"; record: ComplianceForm | PreparedForm }
  | { type: "collection"; record: Schedule }
  | { type: "announcement"; record: Announcement };
export type NoticeCache = {
  reports?: ResidentReport[];
  forms: (ComplianceForm | PreparedForm)[];
  schedules: Schedule[];
  announcements: Announcement[];
};

export function cachedNoticeRecord(
  target: NoticeTarget,
  role: "resident" | "collector",
  cache: NoticeCache,
): NoticeRecord | null {
  if (target.type === "report")
    return role === "resident"
      ? wrap(
          "report",
          cache.reports?.find((item) => item.id === target.recordId),
        )
      : null;
  if (target.type === "form")
    return wrap(
      "form",
      cache.forms.find((item) => item.id === target.recordId),
    );
  if (target.type === "collection")
    return wrap(
      "collection",
      cache.schedules.find((item) => item.id === target.recordId),
    );
  return wrap(
    "announcement",
    cache.announcements.find((item) => item.id === target.recordId),
  );
}
function wrap<T extends NoticeRecord["type"]>(
  type: T,
  record: Extract<NoticeRecord, { type: T }>["record"] | undefined,
) {
  return record ? ({ type, record } as NoticeRecord) : null;
}

export async function loadNoticeRecord(
  target: NoticeTarget,
  userId: string,
  role: "resident" | "collector",
  zone: string,
): Promise<NoticeRecord | null> {
  const identity = await supabase.auth.getUser();
  if (identity.error || identity.data.user?.id !== userId)
    throw new Error("Please sign in again to open this alert.");
  const [roles, profile] = await Promise.all([
    supabase.from("user_roles").select("role").eq("user_id", userId),
    supabase.from("profiles").select("status,zone").eq("id", userId).maybeSingle(),
  ]);
  if (roles.error) throw roles.error;
  if (profile.error) throw profile.error;
  if (trustedRole(roles.data) !== role || !profile.data || profile.data.status === "Disabled")
    return null;
  const verifiedZone = profile.data.zone || "";
  if (target.type === "report") {
    if (role !== "resident") return null;
    const result = await supabase
      .from("reports")
      .select(
        "*,history:report_status_history(id,previous_status,status,notes,reviewer_id,reviewer_name,changed_at,hazardous,legacy)",
      )
      .eq("id", target.recordId)
      .eq("reporter_id", userId)
      .maybeSingle();
    if (result.error) throw result.error;
    return wrap("report", result.data as ResidentReport | undefined);
  }
  if (target.type === "form") {
    let query = supabase.from("compliance_forms").select("*").eq("id", target.recordId);
    if (role === "resident") query = query.eq("resident_id", userId);
    // Collector coverage/assignment is enforced by the existing SELECT policy.
    const result = await query.maybeSingle();
    if (result.error) throw result.error;
    return wrap("form", result.data as ComplianceForm | PreparedForm | undefined);
  }
  if (target.type === "collection") {
    let query = supabase.from("schedules").select("*").eq("id", target.recordId);
    if (role === "collector") query = query.eq("collector_id", userId);
    const result = await query.maybeSingle();
    if (result.error) throw result.error;
    const record = result.data as Schedule | null;
    if (
      !record ||
      (role === "resident" &&
        canonicalServiceZone(record.zone) !== canonicalServiceZone(verifiedZone))
    )
      return null;
    return wrap("collection", record);
  }
  const result = await supabase
    .from("announcements")
    .select("*")
    .eq("id", target.recordId)
    .eq("status", "Published")
    .maybeSingle();
  if (result.error) throw result.error;
  const record = result.data as Announcement | null;
  if (
    !record ||
    (role === "resident"
      ? !announcementVisibleToResident(record, verifiedZone)
      : /^Zone:/i.test(record.audience))
  )
    return null;
  return wrap("announcement", record);
}
