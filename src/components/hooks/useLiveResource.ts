import { useCallback, useEffect, useRef, useState } from "react";
import { REALTIME_SUBSCRIBE_STATES } from "@supabase/supabase-js";
import { getBrowserClient } from "@/lib/supabase-browser";
import { apiFetch } from "@/lib/client-api";

export type LiveTable =
  | "project_members"
  | "level_definitions"
  | "assessments"
  | "assessment_entries"
  | "goals"
  | "goal_progress_updates"
  | "goal_comments";

const POLL_INTERVAL_MS = 15_000;
const SAFETY_POLL_MS = 60_000;
const DEBOUNCE_MS = 200;

/**
 * Keeps server data fresh: Realtime change events (filtered to the project, RLS-scoped) trigger a refetch
 * of `url`, as does every (re)subscription of the channel. A slow safety poll covers events Realtime never
 * delivered (e.g. DELETEs, which a project filter may not match). Falls back to faster polling when the
 * browser Supabase client is not configured.
 */
export function useLiveResource<T>(url: string, initial: T, projectId: string, tables: readonly LiveTable[]) {
  const [data, setData] = useState<T>(initial);
  const [error, setError] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const tablesKey = tables.join(",");

  const refresh = useCallback(async () => {
    try {
      setData(await apiFetch<T>(url));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to refresh");
    }
  }, [url]);

  const scheduleRefresh = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void refresh(), DEBOUNCE_MS);
  }, [refresh]);

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === "visible") scheduleRefresh();
    };
    document.addEventListener("visibilitychange", onVisible);

    const supabase = getBrowserClient();
    if (!supabase) {
      const interval = setInterval(scheduleRefresh, POLL_INTERVAL_MS);
      return () => {
        clearInterval(interval);
        document.removeEventListener("visibilitychange", onVisible);
      };
    }

    const channel = supabase.channel(`project:${projectId}:${tablesKey}:${crypto.randomUUID()}`);
    for (const table of tablesKey.split(",")) {
      channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table, filter: `project_id=eq.${projectId}` },
        scheduleRefresh,
      );
    }
    channel.subscribe((status) => {
      if (status === REALTIME_SUBSCRIBE_STATES.SUBSCRIBED) scheduleRefresh();
    });
    const safetyPoll = setInterval(scheduleRefresh, SAFETY_POLL_MS);

    return () => {
      clearInterval(safetyPoll);
      document.removeEventListener("visibilitychange", onVisible);
      if (timer.current) clearTimeout(timer.current);
      void supabase.removeChannel(channel);
    };
  }, [projectId, tablesKey, scheduleRefresh]);

  return { data, setData, error, refresh };
}
