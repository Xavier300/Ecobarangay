import type { Announcement } from "./resident";
import type { Schedule } from "../shared/schedule";
import { supabase } from "../supabase/client";

export type PreparedForm = {
  id: string;
  schedule_id: string | null;
  collection_date: string | null;
  collection_zone: string | null;
  ready_for_pickup: boolean | null;
  status: string | null;
  household_address: string | null;
  waste_types: string[] | null;
  remarks: string | null;
  review_comment: string | null;
  created_at: string;
  updated_at?: string;
  reviewed_at?: string | null;
};
export type ComplianceDecision = "Verified" | "Rejected";
export type CollectorData = {
  routes: Schedule[];
  forms: PreparedForm[];
  announcements: Announcement[];
};

export async function loadCollectorData(userId: string): Promise<CollectorData> {
  const [routesResult, announcementsResult] = await Promise.all([
    supabase
      .from("schedules")
      .select(
        "id,zone,waste_type,day_of_week,time_start,time_end,status,notes,created_at,updated_at,collector_id",
      )
      .eq("collector_id", userId)
      .order("day_of_week"),
    supabase
      .from("announcements")
      .select("id,title,body,audience,waste_types,published_at,created_at")
      .eq("status", "Published")
      .not("audience", "ilike", "Zone:%")
      .order("published_at", { ascending: false })
      .limit(30),
  ]);
  if (routesResult.error) throw routesResult.error;
  if (announcementsResult.error) throw announcementsResult.error;
  const routes = (routesResult.data || []) as Schedule[];
  // Read the server-authorized inbox, including manual forms routed by resident zone.
  const formsResult = await supabase
    .from("compliance_forms")
    .select(
      "id,schedule_id,collection_date,collection_zone,ready_for_pickup,status,household_address,waste_types,remarks,review_comment,created_at,updated_at,reviewed_at",
    )
    .order("created_at", { ascending: false });
  if (formsResult.error) throw formsResult.error;
  const forms = (formsResult.data || []) as PreparedForm[];
  return { routes, forms, announcements: (announcementsResult.data || []) as Announcement[] };
}

export async function reviewComplianceForm(
  formId: string,
  decision: ComplianceDecision,
  comment = "",
) {
  const reviewComment = comment.trim();
  if (decision === "Rejected" && (!reviewComment || reviewComment.length > 1000)) {
    throw new Error("Please enter a disapproval comment (up to 1,000 characters).");
  }
  const result = await supabase
    .from("compliance_forms")
    .update({ status: decision, review_comment: decision === "Rejected" ? reviewComment : null })
    .eq("id", formId)
    .eq("status", "Under Review")
    .select("id,status")
    .maybeSingle();
  if (result.error) throw result.error;
  if (!result.data) {
    throw new Error(
      "This form was already reviewed or is no longer assigned to your collection. Refresh and try again.",
    );
  }
  return result.data;
}
