import { useEffect, useRef, useState } from "react";
import { useAuth } from "../auth/AuthProvider";
import {
  cachedNoticeRecord,
  loadNoticeRecord,
  type NoticeCache,
  type NoticeRecord,
} from "../services/noticeRecords";
import type { NoticeTarget } from "./notifications";

export function useNoticeNavigation(cache: NoticeCache) {
  const { reports, forms, schedules, announcements } = cache;
  const { user, role, offline, profile } = useAuth();
  const [record, setRecord] = useState<NoticeRecord | null>(null);
  const [target, setTarget] = useState<NoticeTarget | null>(null);
  const [opening, setOpening] = useState(false);
  const [error, setError] = useState("");
  const account = `${user?.id || ""}:${role || ""}`;
  const current = useRef(account);
  current.current = account;
  const request = useRef(0);
  useEffect(() => {
    ++request.current;
    setRecord(null);
    setTarget(null);
    setOpening(false);
    setError("");
  }, [account]);
  useEffect(() => {
    setRecord((previous) => {
      if (!previous || (role !== "resident" && role !== "collector")) return previous;
      const latest = cachedNoticeRecord(
        { type: previous.type, recordId: previous.record.id },
        role,
        { reports, forms, schedules, announcements },
      );
      return latest || previous;
    });
  }, [reports, forms, schedules, announcements, role]);
  async function open(destination: NoticeTarget) {
    if (!user || (role !== "resident" && role !== "collector")) return false;
    const revision = ++request.current;
    setOpening(true);
    setError("");
    try {
      const latest = offline
        ? cachedNoticeRecord(destination, role, cache)
        : await loadNoticeRecord(destination, user.id, role, profile?.zone || "");
      if (current.current !== account || request.current !== revision) return false;
      if (!latest) {
        setRecord(null);
        setTarget(null);
        setError(
          offline
            ? "This item is not available in this phone's saved data. Connect and refresh."
            : "This item is no longer available.",
        );
        return false;
      }
      setTarget(destination);
      setRecord(latest);
      return true;
    } catch (cause) {
      if (current.current === account && request.current === revision)
        setError(
          cause instanceof Error
            ? cause.message
            : "Could not open this item. Refresh and try again.",
        );
      return false;
    } finally {
      if (current.current === account && request.current === revision) setOpening(false);
    }
  }
  return {
    record,
    target,
    opening,
    error,
    open,
    close: () => {
      ++request.current;
      setRecord(null);
      setTarget(null);
      setOpening(false);
    },
    setError,
  };
}
