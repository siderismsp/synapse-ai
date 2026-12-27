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

export interface LatencyHistory {
  [connectionId: string]: number[];
}

interface DashboardContextValue {
  status: StatusResponse | null;
  connections: MaskedConnection[];
  latencyHistory: LatencyHistory;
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
  const [latencyHistory, setLatencyHistory] = useState<LatencyHistory>({});
  const [demoMode, setDemoMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [lastUpdated, setLastUpdated] = useState<string | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const demoModeRef = useRef(demoMode);
  demoModeRef.current = demoMode;

  const fetchConnections = useCallback(async () => {
    // In demo mode, always use the full set of 6 demo connections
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

  const pushLatency = useCallback((nodes: ProviderStatusResult[]) => {
    setLatencyHistory((prev) => {
      const next = { ...prev };
      for (const node of nodes) {
        const history = next[node.connectionId] ?? [];
        history.push(Math.round(node.latencyMs));
        if (history.length > 20) history.shift();
        next[node.connectionId] = history;
      }
      return next;
    });
  }, []);

  const fetchStatus = useCallback(async () => {
    if (demoModeRef.current) {
      const demo = generateDemoStatus();
      setStatus(demo);
      pushLatency(demo.nodes);
      setLastUpdated(new Date().toISOString());
      return;
    }
    try {
      const res = await fetch("/api/status");
      if (res.ok) {
        const data: StatusResponse = await res.json();
        setStatus(data);
        pushLatency(data.nodes);
        setLastUpdated(new Date().toISOString());
      }
    } catch {
      // non-critical
    }
  }, [pushLatency]);

  const startPolling = useCallback(() => {
    if (pollTimerRef.current) clearInterval(pollTimerRef.current);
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
      // Use the full demo connection set so all 6 nodes render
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