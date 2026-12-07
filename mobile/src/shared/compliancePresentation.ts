import { validateCollectionDate } from "./complianceDate";
import {
  wasteCategories,
  declarationRemarks,
  type WasteCategoryCode,
  type WasteSelections,
  type WasteOtherDescriptions,
  type WasteItemQuantities,
} from "./wasteDeclaration";
import type { ComplianceForm } from "../services/resident";

export function friendlyCollectionDate(date: string | null | undefined) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return "Collection date not recorded";
  const parsed = new Date(`${date}T12:00:00Z`);
  return Number.isFinite(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date
    ? parsed.toLocaleDateString("en-PH", {
        timeZone: "Asia/Manila",
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "Collection date not recorded";
}
export function complianceStatus(status: string) {
  const labels: Record<string, string> = {
    "Under Review": "Awaiting Review",
    Verified: "Verified",
    Rejected: "Needs Correction",
  };
  return Object.hasOwn(labels, status) ? labels[status] : status;
}
export function wasteCategoryLabels(codes: string[]) {
  return codes
    .map(
      (code) =>
        (code === "Spec"
          ? "Special Waste"
          : wasteCategories
              .find((category) => category.code === code)
              ?.name.replace(/ Waste$/, "")) || code,
    )
    .join(", ");
}
export function complianceEvents(form: ComplianceForm, weight?: number) {
  return [
    { label: "Submitted", at: form.created_at || null },
    {
      label: form.status === "Under Review" ? "Awaiting Review" : complianceStatus(form.status),
      at: form.reviewed_at || null,
    },
    ...(weight != null && Number.isFinite(weight)
      ? [{ label: `Weight Recorded: ${weight.toFixed(2)} kg`, at: null }]
      : []),
  ];
}
export function declarationErrors(
  input: {
    date: string;
    scheduled: boolean;
    hasSchedule: boolean;
    address: string;
    categories: WasteCategoryCode[];
    selections: WasteSelections;
    others: WasteOtherDescriptions;
    quantities?: WasteItemQuantities;
    ready: boolean;
    confirmed: boolean;
  },
  step: number,
  today?: string,
): Record<string, string> {
  const errors: Record<string, string> = {};
  if (step === 1) {
    if (input.scheduled && !input.hasSchedule)
      errors.date = "Please choose an official collection schedule.";
    else
      try {
        validateCollectionDate(input.date, today);
      } catch (cause) {
        errors.date = input.date ? (cause as Error).message : "Please choose a collection date.";
      }
  }
  if (step === 2 && !input.address.trim()) errors.address = "Please enter your household address.";
  if (step === 3) {
    if (!input.categories.length) errors.waste = "Select at least one specific waste item.";
    for (const code of input.categories) {
      try {
        declarationRemarks([code], input.selections, "", input.others, input.quantities);
      } catch (cause) {
        errors[code] = (cause as Error).message;
      }
    }
    if (!input.ready)
      errors.ready = "Confirm that your waste is properly segregated and ready for collection.";
  }
  if (step === 4 && !input.confirmed)
    errors.confirmed = "Confirm that the declaration is accurate before submitting.";
  return errors;
}
