import { useEffect, useRef, useState } from "react";
import { Alert } from "react-native";
import {
  readNoticeIds,
  readRemovedNoticeIds,
  saveNoticeIds,
  saveRemovedNoticeIds,
} from "./noticePreferences";

export function useNoticePreferences(userId: string) {
  const [readIds, setReadIds] = useState<Set<string>>(new Set());
  const [removedIds, setRemovedIds] = useState<Set<string>>(new Set());
  const currentAccount = useRef(userId);
  const readRef = useRef(readIds);
  const removedRef = useRef(removedIds);
  currentAccount.current = userId;

  useEffect(() => {
    readRef.current = userId ? readNoticeIds(userId) : new Set();
    removedRef.current = userId ? readRemovedNoticeIds(userId) : new Set();
    setReadIds(readRef.current);
    setRemovedIds(removedRef.current);
  }, [userId]);

  function markRead(ids: string[]) {
    if (!userId) return;
    if (currentAccount.current !== userId) return;
    const next = new Set([...readRef.current, ...ids]);
    try {
      saveNoticeIds(userId, next);
      readRef.current = next;
      setReadIds(next);
    } catch {
      Alert.alert("Could not mark as read", "Please try again.");
    }
  }

  function removeNotice(id: string) {
    if (!userId || currentAccount.current !== userId) return false;
    const next = new Set(removedRef.current).add(id);
    try {
      saveRemovedNoticeIds(userId, next);
      removedRef.current = next;
      setRemovedIds(next);
      return true;
    } catch {
      Alert.alert("Could not dismiss alert", "Please try again.");
      return false;
    }
  }

  function restoreNotices(ids?: string[]) {
    if (!userId || currentAccount.current !== userId) return false;
    const next = new Set(removedRef.current);
    if (ids) ids.forEach((id) => next.delete(id));
    else next.clear();
    try {
      saveRemovedNoticeIds(userId, next);
      removedRef.current = next;
      setRemovedIds(next);
      return true;
    } catch {
      Alert.alert("Could not restore alerts", "Please try again.");
      return false;
    }
  }
  return { readIds, removedIds, markRead, removeNotice, restoreNotices };
}
