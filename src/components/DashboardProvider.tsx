"use client";

import React, {
  createContext,
  useContext,
  useState,
  useEffect,
  useCallback,
  useRef,
} from "react";
import type {
  StatusResponse,
  MaskedConnection,
  ProviderStatusResult,
} from "@/lib/types";
import { generateDemoStatus, generateDemoInferenceResult, DEMO_LATENCY_SEEDS, DEMO_CONNECTIONS } from "@/lib/demo-data";

const POLL_INTERVAL_MS = 10_000;
/** Rolling per-node metric history cap (sparklines) */
const HISTORY_CAP = 30;
const HISTORY_STORAGE_KEY = "synapse-metric-history";

export interface LatencyHistory {
  [connectionId: string]: number[];
}

/** Secondary rolling series for gpu nodes (load % + peak temp °C) */
export interface GpuMetricHistory {
  [connectionId: string]: { load: number[]; temp: number[] };
}

const GPU_HISTORY_STORAGE_KEY = "synapse-gpu-metric-history";

/** Load persisted GPU metric history from sessionStorage (refresh-safe) */
function loadGpuHistory(): GpuMetricHistory {
  try {
    const raw = sessionStorage.getItem(GPU_HISTORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as GpuMetricHistory;
    const clean: GpuMetricHistory = {};
    for (const [id, series] of Object.entries(parsed)) {
      const load = Array.isArray(series?.load)
        ? series.load.filter((v) => typeof v === "number").slice(-HISTORY_CAP)
        : [];
      const temp = Array.isArray(series?.temp)
        ? series.temp.filter((v) => typeof v === "number").slice(-HISTORY_CAP)
        : [];
      if (load.length > 0 || temp.length > 0) clean[id] = { load, temp };
    }
    return clean;
  } catch {
    return {};
  }
}

function persistGpuHistory(history: GpuMetricHistory): void {
  try {
    sessionStorage.setItem(GPU_HISTORY_STORAGE_KEY, JSON.stringify(history));
  } catch {
    // non-critical (private mode / quota)
  }
}

/** Load persisted rolling history from sessionStorage (refresh-safe) */
function loadHistory(): LatencyHistory {
  try {
    const raw = sessionStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as LatencyHistory;
    // Defensive shape check
    const clean: LatencyHistory = {};
    for (const [id, values] of Object.entries(parsed)) {
      if (Array.isArray(values)) {
        clean[id] = values.filter((v) => typeof v === "number").slice(-HISTORY_CAP);
      }
    }
    return clean;
  } catch {
    return {};
  }
}

function persistHistory(history: LatencyHistory): void {
  try {
    sessionStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(history));
  } catch {
    // non-critical (private mode / quota)
  }
}

export type ActivityCategory = "health" | "memory" | "system";

export interface ActivityEvent {
  id: string;
  timestamp: number;
  category: ActivityCategory;
  connectionId: string | null;
  nodeLabel: string | null;
  message: string;
}

const MAX_ACTIVITY_EVENTS = 50;

interface DashboardContextValue {
  status: StatusResponse | null;
  connections: MaskedConnection[];
  latencyHistory: LatencyHistory;
  gpuHistory: GpuMetricHistory;
  activity: ActivityEvent[];
  logActivity: (event: Omit<ActivityEvent, "id" | "timestamp">) => void;
  clearActivity: () => void;
  demoMode: boolean;
  loading: boolean;
  lastUpdated: string | null;
  toggleDemoMode: () => void;
  refresh: () => Promise<void>;
  addConnection: (data: Record<string, unknown>) => Promise<void>;
  updateConnection: (id: string, data: Record<string, unknown>) => Promise<void>;
  deleteConnection: (id: string) => Promise<void>;
  testInference: (
    connectionId: string,
  ) => Promise<{ success: boolean; ttftMs?: number; tokensPerSec?: number; totalTokens?: number; responseText?: string; error?: string }>;
  unloadModel: (connectionId: string, model: string) => Promise<boolean>;
}

/** Thrown when a connection API call fails, carrying the server's error message */
export class ConnectionApiError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConnectionApiError";
  }
}

/** Parse a non-OK API response into a useful error message (server JSON or HTTP status) */
async function toConnectionApiError(res: Response): Promise<ConnectionApiError> {
  try {
    const body = await res.json();
    if (body && typeof body.error === "string") {
      return new ConnectionApiError(body.error);
    }
  } catch {
    // non-JSON body — fall through to status-based message
  }
  return new ConnectionApiError(`Request failed (${res.status} ${res.statusText || "error"})`);
}

const DashboardContext = createContext<DashboardContextValue | null>(null);

export function useDashboard(): DashboardContextValue {
  const ctx = useContext(DashboardContext);
  if (!ctx) throw new Error("useDashboard must be used within DashboardProvider");
  return ctx;
}

export function DashboardProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<StatusResponse | null>(null);
  const [connections, setConnections] = useState<MaskedConnection[]>([]);
  const [latencyHistory, setLatencyHistory] = useState<LatencyHistory>(() =>
    loadHistory(),
  );
  const [gpuHistory, setGpuHistory] = useState<GpuMetricHistory>(() =>
    loadGpuHistory(),
  );
  const [activity, setActivity] = useState<ActivityEvent[]>([]);
  const activityIdRef = useRef(0);
  const [demoMode, setDemoMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const demoModeRef = useRef(demoMode);
  demoModeRef.current = demoMode;

  const fetchConnections = useCallback(async () => {
    // In demo mode, always use the full demo connection set
    if (demoModeRef.current) {
      setConnections(DEMO_CONNECTIONS);
      return;
    }
    try {
      const res = await fetch("/api/connections");
      if (res.ok) {
        const data = await res.json();
        setConnections(data.connections ?? []);
      }
    } catch {
      // non-critical
    }
  }, []);

  /**
   * Append one rolling sample per node on every poll. GPU nodes contribute
   * their combined average load (%); everything else contributes latencyMs.
   * History is append-only (never replaced by fresh node payloads) and
   * persisted to sessionStorage so refreshes keep the graphs.
   */
  const pushLatency = useCallback((nodes: ProviderStatusResult[]) => {
    setLatencyHistory((prev) => {
      const next: LatencyHistory = { ...prev };
      for (const node of nodes) {
        let value: number;
        if (node.gpus && node.gpus.length > 0) {
          const avg =
            node.gpus.reduce((sum, g) => sum + g.utilizationPct, 0) /
            node.gpus.length;
          value = Math.round(avg);
        } else if (node.proxmox) {
          // Proxmox cards sparkline HOST CPU, not ping latency
          value = node.proxmox.cpuPercent;
        } else if (
          node.cardMetrics?.sparklinePath &&
          node.rawPayload &&
          typeof node.rawPayload === "object"
        ) {
          // Custom-json cards sparkline the user-chosen numeric field
          const parts = node.cardMetrics.sparklinePath
            .replace(/\[\]/g, "")
            .split(".")
            .filter(Boolean);
          let cursor: unknown = node.rawPayload;
          for (const part of parts) {
            if (cursor == null || typeof cursor !== "object") {
              cursor = undefined;
              break;
            }
            cursor = (cursor as Record<string, unknown>)[part];
          }
          value =
            typeof cursor === "number" && Number.isFinite(cursor)
              ? cursor
              : Math.round(node.latencyMs);
        } else {
          value = Math.round(node.latencyMs);
        }
        const history = [...(next[node.connectionId] ?? []), value];
        if (history.length > HISTORY_CAP) history.splice(0, history.length - HISTORY_CAP);
        next[node.connectionId] = history;
      }
      persistHistory(next);
      return next;
    });

    // Dual GPU buffers: average load % + peak temp °C, appended every poll
    setGpuHistory((prev) => {
      let changed = false;
      const next: GpuMetricHistory = { ...prev };
      for (const node of nodes) {
        if (!node.gpus || node.gpus.length === 0) continue;
        const load = Math.round(
          node.gpus.reduce((sum, g) => sum + g.utilizationPct, 0) /
            node.gpus.length,
        );
        const temp = Math.round(
          Math.max(...node.gpus.map((g) => g.tempC)),
        );
        const series = next[node.connectionId] ?? { load: [], temp: [] };
        const loadArr = [...series.load, load];
        const tempArr = [...series.temp, temp];
        if (loadArr.length > HISTORY_CAP) loadArr.splice(0, loadArr.length - HISTORY_CAP);
        if (tempArr.length > HISTORY_CAP) tempArr.splice(0, tempArr.length - HISTORY_CAP);
        next[node.connectionId] = { load: loadArr, temp: tempArr };
        changed = true;
      }
      if (!changed) return prev;
      persistGpuHistory(next);
      return next;
    });
  }, []);

  const logActivity = useCallback(
    (event: Omit<ActivityEvent, "id" | "timestamp">) => {
      setActivity((prev) => {
        const next: ActivityEvent = {
          ...event,
          id: `act-${++activityIdRef.current}`,
          timestamp: Date.now(),
        };
        const merged = [next, ...prev];
        return merged.length > MAX_ACTIVITY_EVENTS
          ? merged.slice(0, MAX_ACTIVITY_EVENTS)
          : merged;
      });
    },
    [],
  );

  const clearActivity = useCallback(() => setActivity([]), []);

  // Previous poll snapshot for diff-based activity events
  const prevSnapshotRef = useRef<Map<
    string,
    { status: string; models: Set<string>; latency: number[] }
  > | null>(null);
  // GPU state tracking (idle/active transitions + temp thresholds)
  const gpuStateRef = useRef<{ active: boolean; tempBand: number } | null>(null);
  // One-time initial-load summary flag
  const seededSummaryRef = useRef(false);

  /** Log GPU load idle↔active transitions and temperature band crossings */
  const trackGpuActivity = useCallback(
    (nodes: ProviderStatusResult[]) => {
      let totalLoad = 0;
      let gpuCount = 0;
      let peakTemp = 0;
      let label: string | null = null;
      for (const node of nodes) {
        if (!node.gpus || node.gpus.length === 0) continue;
        label = label ?? null;
        for (const gpu of node.gpus) {
          totalLoad += gpu.utilizationPct;
          peakTemp = Math.max(peakTemp, gpu.tempC);
          gpuCount++;
        }
      }
      if (gpuCount === 0) return;
      const avgLoad = totalLoad / gpuCount;

      const prev = gpuStateRef.current;
      if (!prev) {
        gpuStateRef.current = {
          active: avgLoad > 25,
          tempBand: peakTemp >= 85 ? 2 : peakTemp >= 75 ? 1 : 0,
        };
        return;
      }

      const isActive = avgLoad > 25;
      if (!prev.active && isActive) {
        logActivity({
          category: "health",
          connectionId: null,
          nodeLabel: "GPU",
          message: `GPU active — ${Math.round(avgLoad)}% avg load`,
        });
      } else if (prev.active && !isActive && avgLoad < 10) {
        logActivity({
          category: "health",
          connectionId: null,
          nodeLabel: "GPU",
          message: `GPU idle — ${Math.round(avgLoad)}% avg load`,
        });
      }

      const band = peakTemp >= 85 ? 2 : peakTemp >= 75 ? 1 : 0;
      if (band > prev.tempBand) {
        logActivity({
          category: "health",
          connectionId: null,
          nodeLabel: "GPU",
          message: `Peak GPU temp ${peakTemp}°C (${band === 2 ? "≥85" : "≥75"}°C)`,
        });
      }
      gpuStateRef.current = { active: isActive, tempBand: band };
    },
    [logActivity],
  );

  const diffStatusForActivity = useCallback(
    (nodes: ProviderStatusResult[]) => {
      const prev = prevSnapshotRef.current;
      const snapshot = new Map<
        string,
        { status: string; models: Set<string>; latency: number[] }
      >();

      let onlineCount = 0;
      let modelCount = 0;
      for (const node of nodes) {
        if (node.status === "online") onlineCount++;
        modelCount += (node.loadedModels ?? []).length;
        snapshot.set(node.connectionId, {
          status: node.status,
          models: new Set((node.loadedModels ?? []).map((m) => m.id)),
          latency: [],
        });
      }

      // Initial-load summary: one concise System event so the feed is
      // populated immediately instead of staying empty until a diff occurs.
      if (!prev && !seededSummaryRef.current && nodes.length > 0) {
        seededSummaryRef.current = true;
        logActivity({
          category: "system",
          connectionId: null,
          nodeLabel: "Stack",
          message: `${onlineCount}/${nodes.length} nodes online · ${modelCount} model${modelCount === 1 ? "" : "s"} loaded`,
        });
      }

      if (prev) {
        for (const node of nodes) {
          const before = prev.get(node.connectionId);
          if (!before) {
            logActivity({
              category: "health",
              connectionId: node.connectionId,
              nodeLabel: null,
              message: `Node appeared (${node.status})`,
            });
            continue;
          }
          if (before.status !== node.status) {
            logActivity({
              category: "health",
              connectionId: node.connectionId,
              nodeLabel: null,
              message:
                node.status === "online"
                  ? "Back online"
                  : node.status === "degraded"
                    ? "Degraded"
                    : "Went offline",
            });
          }
          // Model load/unload diffs
          const nowModels = snapshot.get(node.connectionId)!.models;
          for (const id of nowModels) {
            if (!before.models.has(id)) {
              logActivity({
                category: "system",
                connectionId: node.connectionId,
                nodeLabel: null,
                message: `Model loaded: ${id}`,
              });
            }
          }
          for (const id of before.models) {
            if (!nowModels.has(id)) {
              logActivity({
                category: "system",
                connectionId: node.connectionId,
                nodeLabel: null,
                message: `Model unloaded: ${id}`,
              });
            }
          }
        }
        for (const id of prev.keys()) {
          if (!snapshot.has(id)) {
            logActivity({
              category: "health",
              connectionId: id,
              nodeLabel: null,
              message: "Node removed from stack",
            });
          }
        }
      }

      prevSnapshotRef.current = snapshot;
      trackGpuActivity(nodes);
    },
    [logActivity, trackGpuActivity],
  );

  const fetchStatus = useCallback(async () => {
    if (demoModeRef.current) {
      const demo = generateDemoStatus();
      setStatus(demo);
      pushLatency(demo.nodes);
      diffStatusForActivity(demo.nodes);
      setLastUpdated(new Date().toISOString());
      return;
    }
    try {
      const res = await fetch("/api/status");
      if (res.ok) {
        const data: StatusResponse = await res.json();
        setStatus(data);
        pushLatency(data.nodes);
        diffStatusForActivity(data.nodes);
        setLastUpdated(new Date().toISOString());
      }
    } catch {
      // non-critical
    }
  }, [pushLatency, diffStatusForActivity]);

  // Latency spike detection: >2x rolling average or >150ms, throttled per node
  const spikeThrottleRef = useRef<Map<string, number>>(new Map());
  useEffect(() => {
    for (const [id, samples] of Object.entries(latencyHistory)) {
      if (samples.length < 5) continue;
      const latest = samples[samples.length - 1];
      const prior = samples.slice(0, -1);
      const rolling = prior.reduce((a, b) => a + b, 0) / prior.length;
      if (!(latest > rolling * 2 || latest > 150)) continue;
      const lastFired = spikeThrottleRef.current.get(id) ?? 0;
      if (Date.now() - lastFired < 120_000) continue; // max 1 spike event / 2 min
      spikeThrottleRef.current.set(id, Date.now());
      logActivity({
        category: "health",
        connectionId: id,
        nodeLabel: null,
        message: `Latency spike: ${latest}ms (avg ${Math.round(rolling)}ms)`,
      });
    }
  }, [latencyHistory, logActivity]);

  const startPolling = useCallback(() => {
    if (pollTimerRef.current) clearInterval(pollTimerRef.current);
    // Skip ticks entirely while the tab is backgrounded; a visibilitychange
    // handler re-polls immediately when the tab returns.
    pollTimerRef.current = setInterval(() => {
      if (document.visibilityState !== "hidden") {
        fetchStatus();
      }
    }, POLL_INTERVAL_MS);
  }, [fetchStatus]);

  useEffect(() => {
    let mounted = true;

    async function init() {
      setLoading(true);
      await Promise.all([fetchConnections(), fetchStatus()]);
      if (mounted) setLoading(false);
      startPolling();
    }
    init();

    const handleVisibility = () => {
      if (document.visibilityState === "visible") {
        fetchStatus();
      }
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      mounted = false;
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [fetchConnections, fetchStatus, startPolling]);

  // Pre-seed latency history and re-poll when demo mode toggles
  useEffect(() => {
    if (demoMode) {
      // Use the full demo connection set so all demo nodes render
      setConnections(DEMO_CONNECTIONS);
      setLatencyHistory((prev) => {
        const next = { ...prev };
        for (const seed of DEMO_LATENCY_SEEDS) {
          next[seed.connectionId] = [...seed.values];
        }
        return next;
      });
    } else {
      // Restore real connections when demo mode is disabled
      fetchConnections();
      // Reset diff baselines so the real stack re-seeds its summary event
      prevSnapshotRef.current = null;
      gpuStateRef.current = null;
      seededSummaryRef.current = false;
    }
    fetchStatus();
  }, [demoMode, fetchStatus, fetchConnections]);

  const toggleDemoMode = useCallback(() => {
    setDemoMode((prev) => !prev);
  }, []);

  const refresh = useCallback(async () => {
    await Promise.all([fetchConnections(), fetchStatus()]);
  }, [fetchConnections, fetchStatus]);

  const addConnection = useCallback(
    async (data: Record<string, unknown>) => {
      const res = await fetch("/api/connections", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw await toConnectionApiError(res);
      // Refetch connections immediately so the sidebar updates even if
      // the status poll is slow or skipped.
      await fetchConnections();
    },
    [fetchConnections],
  );

  const updateConnection = useCallback(
    async (id: string, data: Record<string, unknown>) => {
      const res = await fetch(`/api/connections/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
      });
      if (!res.ok) throw await toConnectionApiError(res);
      await fetchConnections();
    },
    [fetchConnections],
  );

  const deleteConnection = useCallback(
    async (id: string) => {
      const res = await fetch(`/api/connections/${id}`, {
        method: "DELETE",
      });
      if (!res.ok) throw await toConnectionApiError(res);
      await fetchConnections();
    },
    [fetchConnections],
  );

  const testInference = useCallback(
    async (connectionId: string) => {
      if (demoModeRef.current) {
        return generateDemoInferenceResult(connectionId);
      }
      const res = await fetch("/api/test-inference", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectionId }),
      });
      return res.json();
    },
    [],
  );

  const unloadModel = useCallback(
    async (connectionId: string, model: string): Promise<boolean> => {
      const res = await fetch("/api/ollama/unload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ connectionId, model }),
      });
      if (res.ok) {
        // Give the server a moment to persist, then refresh so the new
        // node appears in the sidebar with live status.
        setTimeout(refresh, 500);
        return true;
      }
      return false;
    },
    [fetchStatus],
  );

  return (
    <DashboardContext.Provider
      value={{
        status,
        connections,
        latencyHistory,
        gpuHistory,
        activity,
        logActivity,
        clearActivity,
        demoMode,
        loading,
        lastUpdated,
        toggleDemoMode,
        refresh,
        addConnection,
        updateConnection,
        deleteConnection,
        testInference,
        unloadModel,
      }}
    >
      {children}
    </DashboardContext.Provider>
  );
}