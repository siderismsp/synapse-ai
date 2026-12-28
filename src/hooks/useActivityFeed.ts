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
    status,
    logActivity,
    clearActivity,
  } = useDashboard();

  const seenMemoriesRef = useRef<Set<string>>(new Set());
  const memorySeededRef = useRef(false);
  // Proxmox guest state (running/stopped transitions) + host CPU throttle
  const pveGuestStateRef = useRef<Map<string, string> | null>(null);
  const pveCpuSpikeRef = useRef(0);
  // Services watchlist: per-endpoint up/down transitions
  const svcEndpointStateRef = useRef<Map<string, string> | null>(null);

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
    const timer = setInterval(() => {
      // Skip memory polling while the tab is backgrounded
      if (document.visibilityState !== "hidden") poll();
    }, 60_000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [connections, logActivity]);

  // --- Proxmox guest + host activity ---
  useEffect(() => {
    if (!status || !Array.isArray(status.nodes)) return;
    for (const node of status.nodes) {
      const px = node.proxmox;
      if (!px) continue;
      const name =
        nameByIdRef.current.get(node.connectionId) ?? px.nodeName ?? node.connectionId;

      // Guest running <-> stopped transitions
      const prev = pveGuestStateRef.current ?? new Map<string, string>();
      const now = new Map<string, string>();
      for (const g of [...px.vms, ...px.lxcs]) {
        const key = `${g.type}-${g.vmid}`;
        now.set(key, g.status);
        const before = prev.get(key);
        if (before && before !== g.status) {
          const kind = g.type === "vm" ? "VM" : "LXC";
          logActivity({
            category: "health",
            connectionId: node.connectionId,
            nodeLabel: name,
            message:
              g.status === "running"
                ? `${kind} ${g.name} started`
                : g.status === "stopped"
                  ? `${kind} ${g.name} stopped`
                  : `${kind} ${g.name} ${g.status}`,
          });
        }
      }
      pveGuestStateRef.current = now;

      // Host CPU sustained above 85% (throttled to one event per 5 min)
      if (px.cpuPercent > 85 && Date.now() - pveCpuSpikeRef.current > 300_000) {
        pveCpuSpikeRef.current = Date.now();
        logActivity({
          category: "health",
          connectionId: node.connectionId,
          nodeLabel: name,
          message: `Host CPU high: ${px.cpuPercent}% on ${px.nodeName}`,
        });
      }
    }
  }, [status, logActivity]);

  // --- Services watchlist endpoint transitions ---
  useEffect(() => {
    if (!status || !Array.isArray(status.nodes)) return;
    const next = svcEndpointStateRef.current ?? new Map<string, string>();
    for (const node of status.nodes) {
      const svc = node.services;
      if (!svc) continue;
      const name = nameByIdRef.current.get(node.connectionId) ?? node.connectionId;
      for (const ep of svc.endpoints) {
        const key = `${node.connectionId}:${ep.id}`;
        const before = next.get(key);
        const wasUp = before === "green" || before === "yellow";
        const isUp = ep.status === "green" || ep.status === "yellow";
        if (before && wasUp !== isUp) {
          logActivity({
            category: "health",
            connectionId: node.connectionId,
            nodeLabel: name,
            message: isUp
              ? `Service ${ep.name} back up`
              : `Service ${ep.name} down`,
          });
        }
        next.set(key, ep.status);
      }
    }
    svcEndpointStateRef.current = next;
  }, [status, logActivity]);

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