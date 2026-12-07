import type { ReportStatusEntry, ResidentReport } from "../services/resident";

export function reportStatusHistory(report: ResidentReport): ReportStatusEntry[] {
  return [...(report.history || [])].sort(
    (a, b) => Date.parse(b.changed_at) - Date.parse(a.changed_at) || b.id.localeCompare(a.id),
  );
}

export function reportUpdateBody(report: ResidentReport, entry: ReportStatusEntry): string {
  return `${report.title || "Illegal Dumping Report"} · Reference: ${report.id}\nStatus: ${entry.status}\nOfficial Notes: ${entry.notes || "No additional note recorded."}\nUpdated: ${reportReviewTime(entry.changed_at)}`;
}

export function reportReviewTime(at: string): string {
  return `${new Date(at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })} PHT`;
}
