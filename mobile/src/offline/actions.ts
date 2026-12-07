import { randomUUID } from "expo-crypto";
import { Directory, File, Paths } from "expo-file-system";
import { supabase } from "../supabase/client";
import { submitComplianceForm, submitResidentReport } from "../services/resident";
import { reviewComplianceForm } from "../services/collector";
import { validateCollectionDate } from "../shared/complianceDate";
import { validateDeclarationPayload } from "../shared/wasteDeclaration";
import { validateReportLocation } from "../shared/reportMap";
import { connectionFailed, isConnectionError, isOffline } from "./connection";
import {
  accountScope,
  actionIsSyncing,
  addAction,
  cachedData,
  cacheData,
  flushActions,
  pendingActions,
  removeAction,
  savedAccount,
  type OfflineAccount,
  type Operation,
  type PendingAction,
} from "./store";

let verifiedScope: string | null = null;
export function setVerifiedAccount(account: OfflineAccount | null) {
  verifiedScope = account ? accountScope(account) : null;
}
function canSync(account: OfflineAccount) {
  const active = savedAccount();
  return (
    !isOffline() &&
    !!active &&
    accountScope(active) === accountScope(account) &&
    verifiedScope === accountScope(account)
  );
}
function attachment(action: PendingAction) {
  return action.operation.kind === "report" ? action.operation.input.photo?.uri : undefined;
}
function cleanAttachment(action: PendingAction) {
  const uri = attachment(action);
  const directory = new Directory(Paths.document, "offline-reports", action.userId);
  if (uri?.startsWith(directory.uri.replace(/\/$/, "") + "/")) {
    try {
      const file = new File(uri);
      if (file.exists) file.delete();
    } catch {
      /* A retained file can be cleaned on a later retry. */
    }
  }
}
export function discardSavedAction(userId: string, id: string) {
  if (actionIsSyncing(id)) return;
  const action = pendingActions(userId).find((item) => item.id === id);
  if (!action) return;
  removeAction(userId, id);
  cleanAttachment(action);
}
export async function syncSavedActions(account: OfflineAccount) {
  await flushActions(
    account,
    executeAction,
    () => canSync(account),
    (error) => {
      if (isConnectionError(error)) {
        connectionFailed();
        return true;
      }
      const status = (error as { status?: number })?.status;
      return !!status && status >= 500;
    },
    cleanAttachment,
  );
}
export async function loadSavedData<T>(userId: string, load: () => Promise<T>): Promise<T> {
  const account = savedAccount();
  if (!account || account.user.id !== userId)
    throw new Error("Sign in online to save data for offline use.");
  if (isOffline() || !canSync(account)) {
    const cached = cachedData<T>(account);
    if (!cached) throw new Error("No saved data yet. Connect once and refresh this screen.");
    return cached.data;
  }
  try {
    const data = await load();
    const current = savedAccount();
    if (!current || accountScope(current) !== accountScope(account))
      throw new Error("Your account changed. Refresh and try again.");
    cacheData(account, data);
    return data;
  } catch (error) {
    if (!isConnectionError(error)) throw error;
    connectionFailed();
    const cached = cachedData<T>(account);
    if (!cached) throw new Error("No saved data yet. Connect once and refresh this screen.");
    return cached.data;
  }
}

async function executeAction(action: PendingAction) {
  const operation = action.operation;
  if (operation.kind === "report" || operation.kind === "compliance") {
    const table = operation.kind === "report" ? "reports" : "compliance_forms";
    const owner = operation.kind === "report" ? "reporter_id" : "resident_id";
    const existing = await supabase
      .from(table)
      .select("id")
      .eq("id", action.id)
      .eq(owner, action.userId)
      .maybeSingle();
    if (existing.error) throw existing.error;
    if (existing.data) return;
    if (operation.kind === "report") await submitResidentReport(operation.input, action.id);
    else await submitComplianceForm(operation.input, action.id);
    return;
  }
  if (operation.kind === "review") {
    const existing = await supabase
      .from("compliance_forms")
      .select("id,status,review_comment")
      .eq("id", operation.formId)
      .maybeSingle();
    if (existing.error) throw existing.error;
    if (
      existing.data?.status === operation.decision &&
      (operation.decision !== "Rejected" ||
        existing.data.review_comment === operation.comment.trim())
    )
      return;
    await reviewComplianceForm(operation.formId, operation.decision, operation.comment);
    return;
  }
  const existing = await supabase
    .from("schedules")
    .select("id,status")
    .eq("id", operation.scheduleId)
    .eq("collector_id", action.userId)
    .maybeSingle();
  if (existing.error) throw existing.error;
  if (existing.data?.status === "Completed") return;
  const result = await supabase
    .from("schedules")
    .update({ status: "Completed" })
    .eq("id", operation.scheduleId)
    .eq("collector_id", action.userId)
    .eq("status", "Scheduled")
    .select("id")
    .maybeSingle();
  if (result.error) throw result.error;
  if (!result.data)
    throw new Error(
      "This collection changed or is no longer assigned to you. Refresh and try again.",
    );
}

async function saveOperation(userId: string, operation: Operation) {
  const account = savedAccount();
  const requiredRole =
    operation.kind === "report" || operation.kind === "compliance" ? "resident" : "collector";
  if (!account || account.user.id !== userId || account.role !== requiredRole)
    throw new Error("Sign in online with the correct account before saving this action.");
  const action: PendingAction = {
    id: randomUUID(),
    userId,
    role: account.role,
    zone: account.profile.zone,
    createdAt: new Date().toISOString(),
    status: "pending",
    operation,
  };
  if (operation.kind === "report" && operation.input.photo) {
    const original = new File(operation.input.photo.uri);
    const mime = operation.input.photo.mimeType || original.type || "image/jpeg";
    if (
      !["image/jpeg", "image/png", "image/webp"].includes(mime) ||
      original.size <= 0 ||
      original.size > 5 * 1024 * 1024
    )
      throw new Error("Choose a JPG, PNG or WebP photo smaller than 5 MB.");
    const directory = new Directory(Paths.document, "offline-reports", userId);
    directory.create({ idempotent: true, intermediates: true });
    const file = new File(
      directory,
      action.id + (mime === "image/png" ? ".png" : mime === "image/webp" ? ".webp" : ".jpg"),
    );
    original.copy(file);
    operation.input = {
      ...operation.input,
      photo: {
        uri: file.uri,
        width: operation.input.photo.width,
        height: operation.input.photo.height,
        mimeType: mime,
      },
    };
  }
  try {
    addAction(action);
  } catch (error) {
    cleanAttachment(action);
    throw error;
  }
  if (canSync(account)) await syncSavedActions(account);
  const remaining = pendingActions(userId).find((item) => item.id === action.id);
  if (remaining?.status === "failed") throw new Error(remaining.error);
  return { id: action.id, queued: !!remaining };
}
export async function saveResidentReport(input: Parameters<typeof submitResidentReport>[0]) {
  if (!input.location.trim() || !input.description.trim())
    throw new Error("Enter a location and description.");
  validateReportLocation(input.latitude, input.longitude);
  return saveOperation(input.userId, { kind: "report", input });
}
export async function saveComplianceForm(input: Parameters<typeof submitComplianceForm>[0]) {
  validateDeclarationPayload(input.remarks, input.wasteTypes);
  if (!input.address.trim()) throw new Error("Enter your household address.");
  validateCollectionDate(input.date);
  if (!input.wasteTypes.length) throw new Error("Select at least one waste type.");
  if (!input.ready) throw new Error("Confirm that your waste is ready for collection.");
  const duplicate = pendingActions(input.userId).some(
    (item) => item.operation.kind === "compliance" && item.operation.input.date === input.date,
  );
  if (duplicate)
    throw new Error("A form for this collection date is already saved. Sync or remove it first.");
  return saveOperation(input.userId, { kind: "compliance", input });
}
export async function saveComplianceReview(
  userId: string,
  formId: string,
  decision: "Verified" | "Rejected",
  comment = "",
  label?: string,
) {
  if (decision === "Rejected" && (!comment.trim() || comment.trim().length > 1000))
    throw new Error("Please enter a disapproval comment (up to 1,000 characters).");
  return saveOperation(userId, {
    kind: "review",
    formId,
    decision,
    comment: comment.trim(),
    label,
  });
}
export async function saveCollectionComplete(userId: string, scheduleId: string, label?: string) {
  return saveOperation(userId, { kind: "collection", scheduleId, label });
}
