import type { NoticeTarget } from "../shared/notifications";
type Listener = () => void;
export type NoticeRequest = { target?: NoticeTarget };
let pending: NoticeRequest | null = null;
const listeners = new Set<Listener>();
export function pushNoticeTarget(data: unknown): NoticeTarget | undefined {
  if (!data || typeof data !== "object") return;
  const payload = data as Record<string, unknown>;
  const types = {
    report: "report",
    compliance: "form",
    "collector-compliance": "form",
    schedule: "collection",
    announcement: "announcement",
  } as const;
  const type =
    typeof payload.kind === "string" && Object.hasOwn(types, payload.kind)
      ? types[payload.kind as keyof typeof types]
      : undefined;
  if (
    !type ||
    typeof payload.record_id !== "string" ||
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(payload.record_id)
  )
    return;
  return {
    type,
    recordId: payload.record_id,
    ...(typeof payload.notice_id === "string" &&
    payload.notice_id.length <= 200 &&
    !Array.from(payload.notice_id).some((character) => character.charCodeAt(0) < 32)
      ? { noticeId: payload.notice_id }
      : {}),
  };
}
export function requestNotificationsScreen(data?: unknown) {
  pending = { target: pushNoticeTarget(data) };
  for (const listener of listeners) listener();
}
export function consumeNotificationsScreenRequest(): NoticeRequest | false {
  if (!pending) return false;
  const request = pending;
  pending = null;
  return request;
}
export function subscribeNotificationsScreen(listener: Listener) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
