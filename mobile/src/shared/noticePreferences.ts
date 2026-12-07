function readIds(key: string): Set<string> {
  try {
    const values: unknown = JSON.parse(localStorage.getItem(key) || "[]");
    return new Set(
      Array.isArray(values) ? values.filter((id): id is string => typeof id === "string") : [],
    );
  } catch {
    return new Set();
  }
}

export function readNoticeIds(userId: string): Set<string> {
  return readIds(`ecobarangay_mobile_notice_reads_${userId}`);
}

export function saveNoticeIds(userId: string, ids: Set<string>) {
  localStorage.setItem(`ecobarangay_mobile_notice_reads_${userId}`, JSON.stringify([...ids]));
}

export function readRemovedNoticeIds(userId: string): Set<string> {
  return readIds(`ecobarangay_mobile_notice_removed_${userId}`);
}

export function saveRemovedNoticeIds(userId: string, ids: Set<string>) {
  localStorage.setItem(`ecobarangay_mobile_notice_removed_${userId}`, JSON.stringify([...ids]));
}
