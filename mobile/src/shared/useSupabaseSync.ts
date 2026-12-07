import { useEffect, useRef } from "react";
import { AppState } from "react-native";
import { supabase } from "../supabase/client";

export type WatchedTable = {
  table:
    | "announcements"
    | "schedules"
    | "reports"
    | "report_status_history"
    | "compliance_forms"
    | "waste_entries"
    | "collector_zone_assignments";
};

/** Changes are invalidation hints. Each refresh queries Supabase under the user's RLS policies. */
export function useSupabaseSync(
  scope: string,
  watched: WatchedTable[],
  refresh: () => Promise<void>,
) {
  const latestRefresh = useRef(refresh);
  latestRefresh.current = refresh;
  const watchedKey = JSON.stringify([...new Set(watched.map(({ table }) => table))].sort());

  useEffect(() => {
    if (!scope) return;
    const tables = JSON.parse(watchedKey) as WatchedTable["table"][];
    const channel = supabase.channel(`mobile-sync:${scope}`);
    let debounceTimer: ReturnType<typeof setTimeout> | undefined;
    let refreshRunning = false;
    let refreshQueued = false;
    let disposed = false;

    const runRefresh = async () => {
      if (disposed) return;
      if (refreshRunning) {
        refreshQueued = true;
        return;
      }
      refreshRunning = true;
      try {
        do {
          refreshQueued = false;
          await latestRefresh.current();
        } while (refreshQueued && !disposed);
      } finally {
        refreshRunning = false;
      }
    };
    const invalidate = () => {
      if (disposed) return;
      if (debounceTimer) clearTimeout(debounceTimer);
      debounceTimer = setTimeout(() => {
        debounceTimer = undefined;
        void runRefresh();
      }, 300);
    };

    for (const table of tables) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, invalidate);
    }
    // A fresh read closes the gap between the initial query and the subscription.
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") invalidate();
    });
    const foreground = AppState.addEventListener("change", (state) => {
      if (state === "active") invalidate();
    });
    return () => {
      disposed = true;
      if (debounceTimer) clearTimeout(debounceTimer);
      foreground.remove();
      void supabase.removeChannel(channel);
    };
  }, [scope, watchedKey]);
}
