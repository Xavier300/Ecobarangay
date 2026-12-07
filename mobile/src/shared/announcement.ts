import type { Announcement } from "../services/resident";

export function announcementType(audience: string): "Warning" | "Notice" | "Info" {
  if (/warning/i.test(audience)) return "Warning";
  if (/info/i.test(audience)) return "Info";
  return "Notice";
}

export function announcementWasteTypes(announcement: Announcement): string[] {
  return announcement.waste_types || [];
}

export function announcementPublishedDate(announcement: Announcement): string {
  const date = new Date(announcement.published_at || announcement.created_at);
  return Number.isNaN(date.getTime())
    ? "Date unavailable"
    : date.toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
}

export function announcementNoticeBody(announcement: Announcement): string {
  const waste = announcementWasteTypes(announcement);
  return `${announcementType(announcement.audience)} · Waste: ${waste.join(", ") || "Not specified"}\n${announcement.body || "No additional details."}`;
}
