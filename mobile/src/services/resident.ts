import { occurrenceDates, addCalendarDays, manilaDateKey } from "../shared/recurrence";
import { randomUUID } from "expo-crypto";
import { File } from "expo-file-system";
import type * as ImagePicker from "expo-image-picker";
import { collectionDate, dateKey, type Schedule } from "../shared/schedule";
import { distinctResidentCollections, isZoneAudienceVisible } from "../shared/zones";
import { canonicalServiceZone, standardZones } from "../shared/serviceAreas";
import { supabase } from "../supabase/client";
import { validateCollectionDate } from "../shared/complianceDate";
import { validateDeclarationPayload } from "../shared/wasteDeclaration";
import { validateReportLocation } from "../shared/reportMap";

export type ResidentReport = {
  id: string;
  title: string | null;
  description: string | null;
  location: string | null;
  status: string;
  severity: string;
  created_at: string;
  updated_at: string;
  photo_url: string | null;
  rejection_reason: string | null;
  official_notes?: string | null;
  reviewed_by?: string | null;
  reviewed_at?: string | null;
  has_hazardous_history?: boolean;
  history?: ReportStatusEntry[];
};
export type ReportStatusEntry = {
  id: string;
  previous_status: string | null;
  status: string;
  notes: string | null;
  reviewer_id: string | null;
  reviewer_name: string | null;
  changed_at: string;
  hazardous: boolean;
  legacy: boolean;
};
export type ComplianceForm = {
  id: string;
  schedule_id: string | null;
  collection_date: string | null;
  household_address: string | null;
  waste_types: string[];
  remarks: string | null;
  review_comment: string | null;
  status: string;
  ready_for_pickup: boolean | null;
  created_at: string;
  updated_at?: string;
  reviewed_at?: string | null;
  collection_zone?: string | null;
};
export type Announcement = {
  id: string;
  title: string;
  body: string | null;
  audience: string;
  waste_types: string[];
  published_at: string | null;
  created_at: string;
};
export type ResidentData = {
  schedules: Schedule[];
  reports: ResidentReport[];
  forms: ComplianceForm[];
  announcements: Announcement[];
  formWeights: Record<string, number>;
  household?: { address: string | null; purok: string | null } | null;
  profilePurok?: string | null;
};

export async function loadResidentData(userId: string): Promise<ResidentData> {
  const [schedules, reports, forms, announcements, weights, household, profile] = await Promise.all(
    [
      supabase
        .from("schedules")
        .select(
          "id,zone,waste_type,day_of_week,time_start,time_end,status,notes,created_at,updated_at,collector_id",
        )
        .in("status", ["Scheduled", "Completed", "Missed"]),
      supabase
        .from("reports")
        .select(
          "id,title,description,location,status,severity,created_at,updated_at,photo_url,rejection_reason,official_notes,reviewed_by,reviewed_at,has_hazardous_history,history:report_status_history(id,previous_status,status,notes,reviewer_id,reviewer_name,changed_at,hazardous,legacy)",
        )
        .eq("reporter_id", userId)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("compliance_forms")
        .select(
          "id,schedule_id,collection_date,collection_zone,household_address,waste_types,remarks,review_comment,status,ready_for_pickup,created_at,updated_at,reviewed_at",
        )
        .eq("resident_id", userId)
        .order("created_at", { ascending: false })
        .limit(100),
      supabase
        .from("announcements")
        .select("id,title,body,audience,waste_types,published_at,created_at")
        .eq("status", "Published")
        .order("published_at", { ascending: false })
        .limit(30),
      supabase
        .from("waste_entries")
        .select("compliance_form_id,total_weight")
        .eq("user_id", userId)
        .not("compliance_form_id", "is", null),
      supabase.from("households").select("address,purok").eq("user_id", userId).maybeSingle(),
      supabase.from("profiles").select("purok").eq("id", userId).maybeSingle(),
    ],
  );
  const error =
    schedules.error ||
    reports.error ||
    forms.error ||
    announcements.error ||
    weights.error ||
    household.error ||
    profile.error;
  if (error) throw error;
  return {
    household: household.data,
    profilePurok: profile.data?.purok || null,
    schedules: ((schedules.data || []) as Schedule[]).filter((schedule) =>
      standardZones.includes(canonicalServiceZone(schedule.zone)),
    ),
    reports: (reports.data || []) as ResidentReport[],
    forms: (forms.data || []) as ComplianceForm[],
    announcements: (announcements.data || []) as Announcement[],
    formWeights: Object.fromEntries(
      (weights.data || [])
        .filter((row) => row.compliance_form_id)
        .map((row) => [row.compliance_form_id, Number(row.total_weight || 0)]),
    ),
  };
}

export function announcementVisibleToResident(announcement: Announcement, zone: string) {
  return isZoneAudienceVisible(announcement.audience, zone);
}

export function nextCollectionDates(
  schedules: Schedule[],
  from: Date | string = new Date(),
  days = 45,
  now = new Date(),
) {
  const key = typeof from === "string" ? from : manilaDateKey(from);
  const through = addCalendarDays(key, days - 1);
  return distinctResidentCollections(
    schedules.flatMap((schedule) =>
      occurrenceDates(schedule, key, through, now).map((date) => ({ date, schedule })),
    ),
  ).sort(
    (a, b) =>
      a.date.localeCompare(b.date) ||
      (a.schedule.time_start || "").localeCompare(b.schedule.time_start || ""),
  );
}

export async function submitResidentReport(
  input: {
    userId: string;
    wasteType: string;
    severity: string;
    description: string;
    location: string;
    latitude: number | null;
    longitude: number | null;
    photo: ImagePicker.ImagePickerAsset | null;
  },
  operationId?: string,
) {
  if (!input.location.trim() || !input.description.trim())
    throw new Error("Enter a location and description.");
  validateReportLocation(input.latitude, input.longitude);
  let photoPath: string | null = null;
  if (input.photo) {
    const file = new File(input.photo.uri);
    const mime = input.photo.mimeType || file.type || "image/jpeg";
    if (!["image/jpeg", "image/png", "image/webp"].includes(mime))
      throw new Error("Choose a JPG, PNG, or WebP photo.");
    if (file.size <= 0 || file.size > 5 * 1024 * 1024)
      throw new Error("Choose a photo smaller than 5 MB.");
    const ext = mime === "image/png" ? "png" : mime === "image/webp" ? "webp" : "jpg";
    photoPath = `${input.userId}/${operationId || randomUUID()}.${ext}`;
    const upload = await supabase.storage
      .from("report-photos")
      .upload(photoPath, await file.arrayBuffer(), { contentType: mime, upsert: false });
    if (upload.error && !(operationId && /already exists|duplicate/i.test(upload.error.message)))
      throw upload.error;
  }
  const result = await supabase
    .from("reports")
    .insert({
      ...(operationId ? { id: operationId } : {}),
      reporter_id: input.userId,
      title: input.wasteType,
      description: input.description.trim(),
      location: input.location.trim(),
      latitude: input.latitude,
      longitude: input.longitude,
      severity: input.severity === "Medium" ? "Med" : input.severity,
      status: "Pending",
      photo_url: photoPath,
    })
    .select("id")
    .single();
  if (result.error) {
    // Retain deterministic uploads for outbox retries after an uncertain response.
    if (photoPath && !operationId) await supabase.storage.from("report-photos").remove([photoPath]);
    throw result.error;
  }
  return result.data;
}

export async function submitComplianceForm(
  input: {
    userId: string;
    address: string;
    scheduleId: string | null;
    date: string;
    wasteTypes: string[];
    remarks: string;
    ready: boolean;
  },
  operationId?: string,
) {
  if (!input.address.trim()) throw new Error("Enter your household address.");
  validateCollectionDate(input.date);
  if (!input.wasteTypes.length) throw new Error("Select at least one waste type.");
  validateDeclarationPayload(input.remarks, input.wasteTypes);
  if (!input.ready) throw new Error("Confirm that your waste is ready for collection.");
  const result = await supabase
    .from("compliance_forms")
    .insert({
      ...(operationId ? { id: operationId } : {}),
      resident_id: input.userId,
      household_address: input.address.trim(),
      schedule_id: input.scheduleId || null,
      collection_date: input.date,
      waste_types: input.wasteTypes,
      remarks: input.remarks.trim(),
      ready_for_pickup: true,
      status: "Under Review",
    })
    .select("id")
    .single();
  if (result.error) {
    if (result.error.code === "23505")
      throw new Error("Your household already submitted a form for this collection date.");
    throw result.error;
  }
  return result.data;
}

export async function reportPhotoUrl(path: string) {
  const result = await supabase.storage.from("report-photos").createSignedUrl(path, 300);
  if (result.error) throw result.error;
  return result.data.signedUrl;
}
