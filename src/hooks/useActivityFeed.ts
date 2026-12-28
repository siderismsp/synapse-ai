"use client";

import { useEffect, useRef } from "react";
import {
  useDashboard,
  type ActivityEvent,
} from "@/components/DashboardProvider";

export interface EmitActivity {
  category: "health" | "memory" | "system";
  connectionId: string | null;
  message: string;
}

export interface ActivityFeed {
  events: ActivityEvent[];
  clear: () => void;
  /** Emit a local action event (topology save, connection add/edit, playground prompt) */
  emit: (event: EmitActivity) => void;
}

/**
 * Lightweight client-side activity feed (history capped at 50 events).
 *
 * Sources:
 *  - Polling diffs (handled in DashboardProvider): node online/offline
 *    transitions, model load/unload, latency spikes.
 *  - Hindsight recent memories: newest ingested memories surfaced from the
 *    read-only /api/hindsight/[id]/graph proxy, sorted by date. The initial
 *    pass seeds the seen-set silently so only genuinely new memories log.
 *  - Local actions via emit() (wired by TopologyMap / modals / Playground).
 */
export function useActivityFeed(): ActivityFeed {
  const {
    activity,
    connections,
    logActivity,
    clearActivity,
  } = useDashboard();

  const seenMemoriesRef = useRef<Set<string>>(new Set());
  const memorySeededRef = useRef(false);

  // Map connection id → display name for local-action events
  const nameByIdRef = useRef<Map<string, string>>(new Map());
  nameByIdRef.current = new Map(connections.map((c) => [c.id, c.name]));

  // --- Hindsight recent memories (read-only graph proxy) ---
  useEffect(() => {
    const hindsight = connections.filter((c) => c.type === "hindsight");
    if (hindsight.length === 0) return;
    let cancelled = false;

    const poll = async () => {
      for (const conn of hindsight) {
        try {
          const res = await fetch(`/api/hindsight/${conn.id}/graph?limit=200`);
          if (!res.ok) continue;
          const data = (await res.json()) as {
            nodes?: Array<{ id: string; label: string; text?: string; date?: string }>;
          };
          if (cancelled || !data.nodes) continue;

          // Sort by the actual timestamp field when present (date; some
          // deployments expose created_at/timestamp — checked defensively);
          // fall back to the last items in the array so recent entries always
          // render even without timestamps.
          const withTimestamp = data.nodes.filter(
            (n) => n.date && !Number.isNaN(Date.parse(n.date)),
          );
          const recent =
            withTimestamp.length > 0
              ? withTimestamp.sort((a, b) => (a.date! < b.date! ? 1 : -1)).slice(0, 8)
              : data.nodes.slice(-8);

          for (const mem of recent) {
            if (seenMemoriesRef.current.has(mem.id)) continue;
            seenMemoriesRef.current.add(mem.id);
            // Seed pass logs only the newest few; later polls stay quiet for
            // known ids (new memories log as they arrive).
            if (!memorySeededRef.current) {
              if (recent.indexOf(mem) >= 5) continue;
            }
            const summary =
              mem.text && mem.text.length > 70
                ? `${mem.text.slice(0, 70)}…`
                : (mem.text ?? mem.label);
            logActivity({
              category: "memory",
              connectionId: conn.id,
              nodeLabel: conn.name,
              message: `New memory: ${summary}`,
            });
          }
        } catch {
          // non-critical
        }
      }
      memorySeededRef.current = true;
    };

    poll();
    const timer = setInterval(poll, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [connections, logActivity]);

  const emit = (event: EmitActivity) => {
    logActivity({
      ...event,
      nodeLabel: event.connectionId
        ? (nameByIdRef.current.get(event.connectionId) ?? event.connectionId)
        : null,
    });
  };

  return { events: activity, clear: clearActivity, emit };
}