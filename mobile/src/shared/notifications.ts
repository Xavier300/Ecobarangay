import { occurrenceDates } from "./recurrence";
import { collectionDate, displayTime, type Schedule } from "./schedule";
import type { Announcement, ResidentData } from "../services/resident";
import { announcementNoticeBody } from "./announcement";
import type { PreparedForm } from "../services/collector";
import { reportStatusHistory, reportUpdateBody, reportReviewTime } from "./reportReview";
import { complianceStatus, friendlyCollectionDate } from "./compliancePresentation";

export type NoticeType = "report" | "form" | "collection" | "announcement";
export type NoticePriority = "urgent" | "important" | "informational";
export type NoticeTarget = {
  type: NoticeType;
  recordId: string;
  occurrenceDate?: string;
  noticeId?: string;
};
export type Notice = {
  id: string;
  icon: string;
  title: string;
  body: string;
  at: number;
  type: NoticeType;
  priority: NoticePriority;
  destination: NoticeTarget;
  actionLabel: string;
  details: { label: string; value: string }[];
};

export function philippineDateKey(at: number) {
  return new Date(at + 8 * 3600000).toISOString().slice(0, 10);
}
export function exactNoticeTime(at: number) {
  return Number.isFinite(at)
    ? `${new Date(at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })} PHT`
    : "Time unavailable";
}
export function relativeNoticeTime(at: number, now = Date.now()) {
  const minutes = Math.floor((now - at) / 60000);
  if (minutes < 0) return exactNoticeTime(at);
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes} ${minutes === 1 ? "minute" : "minutes"} ago`;
  if (minutes < 1440) {
    const hours = Math.floor(minutes / 60);
    return `${hours} ${hours === 1 ? "hour" : "hours"} ago`;
  }
  return exactNoticeTime(at);
}
export function noticeDateGroup(at: number, now = Date.now()) {
  const today = philippineDateKey(now),
    yesterday = philippineDateKey(now - 86400000);
  const key = philippineDateKey(at);
  if (key === today) return "Today";
  if (key === yesterday) return "Yesterday";
  const day = new Date(`${today}T00:00:00Z`);
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7));
  return key >= day.toISOString().slice(0, 10) && key < today ? "This Week" : "Earlier";
}
export function groupNotices(notices: Notice[], now = Date.now()) {
  return ["Today", "Yesterday", "This Week", "Earlier"]
    .map((title) => ({
      title,
      data: notices
        .filter((item) => Number.isFinite(item.at) && noticeDateGroup(item.at, now) === title)
        .sort((a, b) => b.at - a.at || a.id.localeCompare(b.id)),
    }))
    .filter((section) => section.data.length);
}
export function announcementNotice(item: Announcement): Notice {
  return {
    id: `announcement:${item.id}`,
    icon: "announcements",
    type: "announcement",
    title: item.title || "Barangay announcement",
    body: announcementNoticeBody(item).slice(0, 180),
    at: Date.parse(item.published_at || item.created_at),
    priority: "informational",
    destination: { type: "announcement", recordId: item.id },
    actionLabel: "Read Announcement",
    details: [
      { label: "Published", value: reportReviewTime(item.published_at || item.created_at) },
    ],
  };
}
export function collectionNotices(schedules: Schedule[], collector: boolean, now: Date): Notice[] {
  const notices: Notice[] = [];
  for (let offset = 0; offset <= 1; offset++) {
    const key = philippineDateKey(now.getTime() + offset * 86400000);
    const day = new Date(`${key}T00:00:00+08:00`);
    for (const item of schedules) {
      if (!occurrenceDates(item, key, key, now, { includeElapsedToday: collector }).length)
        continue;
      notices.push({
        id: `${collector ? "collector" : "schedule"}:${item.id}:${key}`,
        icon: "schedule",
        type: "collection",
        title: `${collector ? "Assigned collection" : "Collection"} ${offset === 0 ? "today" : "tomorrow"}`,
        body: `${item.zone} · ${item.waste_type || "Waste type pending"} · ${displayTime(item)}`,
        at: Date.parse(item.updated_at || item.created_at || day.toISOString()),
        priority: offset === 0 ? "urgent" : "important",
        destination: { type: "collection", recordId: item.id, occurrenceDate: key },
        actionLabel: collector ? "View Assignment" : "View Schedule",
        details: [
          { label: "Zone", value: item.zone },
          { label: "Waste type", value: item.waste_type || "Not specified" },
          { label: "Collection date", value: key },
          { label: "Time", value: displayTime(item) },
          { label: "Schedule status", value: item.status },
        ],
      });
    }
    // A verified status update is a notice event; no cancellation is inferred from text.
  }
  for (const item of schedules) {
    if (!item.updated_at || item.updated_at === item.created_at || item.status === "Completed")
      continue;
    notices.push({
      id: `schedule-change:${item.id}:${item.updated_at}`,
      icon: "schedule",
      type: "collection",
      title: item.status === "Cancelled" ? "Collection cancelled" : "Collection schedule updated",
      body: `${item.zone} · ${item.waste_type} · ${item.status}`,
      at: Date.parse(item.updated_at),
      priority: item.status === "Cancelled" ? "urgent" : "important",
      destination: {
        type: "collection",
        recordId: item.id,
        occurrenceDate: collectionDate(item) || undefined,
      },
      actionLabel: collector ? "View Assignment" : "View Schedule",
      details: [
        { label: "Zone", value: item.zone },
        { label: "Waste type", value: item.waste_type },
        { label: "Time", value: displayTime(item) },
        { label: "Schedule status", value: item.status },
        { label: "Updated", value: reportReviewTime(item.updated_at) },
      ],
    });
  }
  return notices;
}
export function residentNotices(data: ResidentData, now = new Date()): Notice[] {
  const notices: Notice[] = data.announcements.map(announcementNotice);
  for (const item of data.reports) {
    if (item.history?.length) {
      for (const entry of reportStatusHistory(item)) {
        if (!entry.reviewer_id && (!entry.legacy || entry.status === "Pending")) continue;
        notices.push({
          id: `report-history:${entry.id}`,
          icon: "history",
          type: "report",
          title: "Report Status Updated",
          body: reportUpdateBody(item, entry),
          at: Date.parse(entry.changed_at),
          priority:
            item.status === "Hazardous" && entry.status === "Hazardous" ? "urgent" : "important",
          destination: { type: "report", recordId: item.id },
          actionLabel: "View Report",
          details: [
            { label: "Current status", value: item.status },
            ...(item.status !== entry.status
              ? [{ label: "This history update", value: entry.status }]
              : []),
            { label: "Location", value: item.location || "Not recorded" },
          ],
        });
      }
    } else {
      notices.push({
        id: `report:${item.id}:${item.status}`,
        icon: "history",
        type: "report",
        title: `Report ${item.status}`,
        body: `${item.title || "Illegal Dumping Report"} · Reference: ${item.id}\nStatus: ${item.status}${item.official_notes || item.rejection_reason ? `\nOfficial Notes: ${item.official_notes || item.rejection_reason}` : ""}`,
        at: Date.parse(item.reviewed_at || item.updated_at || item.created_at),
        priority: item.status === "Hazardous" ? "urgent" : "important",
        destination: { type: "report", recordId: item.id },
        actionLabel: "View Report",
        details: [{ label: "Location", value: item.location || "Not recorded" }],
      });
    }
  }
  for (const item of data.forms) {
    const decision = item.status !== "Under Review";
    const stamp = decision ? item.reviewed_at || item.updated_at : item.created_at;
    notices.push({
      id: `compliance:${item.id}:${item.status}`,
      icon: "forms",
      type: "form",
      title: `Compliance form ${complianceStatus(item.status)}`,
      body: `Collection date: ${friendlyCollectionDate(item.collection_date)}\nYour Self-Compliance declaration is ${complianceStatus(item.status).toLowerCase()}.${item.review_comment ? `\nReviewer Notes: ${item.review_comment}` : ""}`,
      at: Date.parse(stamp || item.created_at),
      priority: decision ? "important" : "informational",
      destination: { type: "form", recordId: item.id },
      actionLabel: "View Declaration",
      details: [
        { label: "Collection date", value: item.collection_date || "Not specified" },
        {
          label: "Zone",
          value:
            item.collection_zone ||
            data.schedules.find((schedule) => schedule.id === item.schedule_id)?.zone ||
            "Not recorded",
        },
        { label: "Review status", value: complianceStatus(item.status) },
        ...(!stamp && decision
          ? [{ label: "Timestamp", value: "Review time not recorded; showing submission time." }]
          : []),
      ],
    });
  }
  notices.push(...collectionNotices(data.schedules, false, now));
  return notices
    .filter((item) => Number.isFinite(item.at))
    .sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))
    .slice(0, 100);
}
export function collectorNotices(
  schedules: Schedule[],
  announcements: Announcement[] = [],
  forms: PreparedForm[] = [],
  now = new Date(),
): Notice[] {
  const notices: Notice[] = announcements.map(announcementNotice);
  for (const form of forms) {
    if (form.status !== "Under Review") continue;
    notices.push({
      id: `collector-compliance:${form.id}:${form.status}`,
      icon: "forms",
      type: "form",
      title: "Resident compliance form needs review",
      body: `${form.household_address || "A household"} submitted a waste declaration${form.collection_date ? ` for ${form.collection_date}` : ""}.`,
      at: Date.parse(form.created_at),
      priority: "important",
      destination: { type: "form", recordId: form.id },
      actionLabel: "Review Form",
      details: [
        {
          label: "Zone",
          value:
            form.collection_zone ||
            schedules.find((schedule) => schedule.id === form.schedule_id)?.zone ||
            "Not recorded",
        },
        { label: "Review status", value: form.status },
      ],
    });
  }
  notices.push(...collectionNotices(schedules, true, now));
  return notices
    .filter((item) => Number.isFinite(item.at))
    .sort((a, b) => b.at - a.at || a.id.localeCompare(b.id))
    .slice(0, 100);
}
export { readNoticeIds, saveNoticeIds } from "./noticePreferences";
