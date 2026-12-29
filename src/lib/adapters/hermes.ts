import type {
  ProviderAdapter,
  ProviderStatusResult,
  ConnectionConfig,
  HermesComponentStatus,
  HermesStatus,
} from "../types";
import { resolveApiKey } from "../config";

/**
 * Hermes Agent Gateway adapter.
 *
 * Primary source is the unauthenticated `/api/status` endpoint (Hermes ≥ 1.0
 * dashboard API); older builds fall back to `/api/health` and the other
 * legacy endpoints. Extracts the full component telemetry when available
 * (version, release date, overall status, gateway state, platform counts,
 * recent unhandled errors, per-component status) while keeping the legacy
 * `gatewayStatus` / `activeSessions` fields for back-compat.
 */
export const hermesAdapter: ProviderAdapter = {
  type: "hermes",

  async getStatus(config: ConnectionConfig): Promise<ProviderStatusResult> {
    const startTime = Date.now();
    const baseUrl = config.baseUrl.replace(/\/+$/, "");
    const apiKey = resolveApiKey(config);

    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    // Prefer /api/status (rich, unauthenticated); fall back through the
    // legacy health endpoints for older Hermes versions.
    const endpoints = ["/api/status", "/api/health", "/status", "/health"];

    for (const endpoint of endpoints) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), 3000);

        let res: Response;
        try {
          res = await fetch(`${baseUrl}${endpoint}`, {
            headers,
            signal: controller.signal,
          });
        } finally {
          clearTimeout(timeout);
        }

        if (!res.ok) continue;

        const data: unknown = await res.json();
        if (!data || typeof data !== "object") continue;

        const payload = data as Record<string, unknown>;
        const latencyMs = Date.now() - startTime;

        // Legacy /api/health shape: { status: "healthy", active_sessions: N }
        const rawStatus =
          typeof payload.status === "string" ? payload.status : undefined;

        // Active sessions: check several known shapes.
        let activeSessions: number | undefined;
        const sessionCandidates = [
          payload.active_sessions,
          (payload.sessions as Record<string, unknown> | undefined)?.active,
          (payload.stats as Record<string, unknown> | undefined)?.active_sessions,
          (payload.sessions as Record<string, unknown> | undefined)?.total,
        ];
        for (const c of sessionCandidates) {
          if (typeof c === "number") {
            activeSessions = c;
            break;
          }
        }

        // Components block: { gateway: {state}, dashboard: {...},
        // storage: {...}, platforms: { configured, connected, ... } }
        const comps =
          payload.components != null && typeof payload.components === "object"
            ? (payload.components as Record<string, unknown>)
            : undefined;

        const plat = comps?.platforms as Record<string, unknown> | undefined;
        let platforms: HermesStatus["platforms"];
        if (
          plat &&
          typeof plat.configured === "number" &&
          typeof plat.connected === "number"
        ) {
          platforms = { configured: plat.configured, connected: plat.connected };
        }

        // Gateway state: string field, boolean field, or component state.
        let gatewayState: string | undefined;
        if (typeof payload.gateway_state === "string") {
          gatewayState = payload.gateway_state;
        } else if (typeof payload.gateway_running === "boolean") {
          gatewayState = payload.gateway_running ? "running" : "stopped";
        } else if (comps?.gateway && typeof comps.gateway === "object") {
          const gwState = (comps.gateway as Record<string, unknown>).state;
          if (typeof gwState === "string") gatewayState = gwState;
        }

        // Recent unhandled errors surfaced by the dashboard component.
        let recentErrors: number | undefined;
        const dash = comps?.dashboard as Record<string, unknown> | undefined;
        if (typeof dash?.recent_unhandled_errors === "number") {
          recentErrors = dash.recent_unhandled_errors;
        }

        // Per-component status list for the known Hermes subsystems.
        const toComponentStatus = (
          name: string,
          comp: unknown,
        ): HermesComponentStatus | null => {
          if (!comp || typeof comp !== "object") return null;
          const raw = comp as Record<string, unknown>;
          const statusVal =
            typeof raw.state === "string"
              ? raw.state
              : typeof raw.status === "string"
                ? raw.status
                : null;
          if (!statusVal) return null;
          return { name, status: statusVal };
        };
        const components: HermesComponentStatus[] = [];
        if (comps) {
          const known = ["gateway", "dashboard", "storage", "platforms"];
          for (const name of known) {
            const cs = toComponentStatus(name, comps[name]);
            if (cs) components.push(cs);
          }
          for (const [name, comp] of Object.entries(comps)) {
            if (known.includes(name)) continue;
            const cs = toComponentStatus(name, comp);
            if (cs) components.push(cs);
          }
        }

        const hermes: HermesStatus = {
          components,
          ...(typeof payload.version === "string"
            ? { version: payload.version }
            : {}),
          ...(typeof payload.release_date === "string"
            ? { releaseDate: payload.release_date }
            : {}),
          ...(typeof payload.overall === "string"
            ? { overall: payload.overall }
            : {}),
          ...(gatewayState !== undefined ? { gatewayState } : {}),
          ...(platforms ? { platforms } : {}),
          ...(recentErrors !== undefined ? { recentErrors } : {}),
        };

        return {
          connectionId: config.id,
          status: "online",
          latencyMs,
          timestamp: new Date().toISOString(),
          gatewayStatus: rawStatus ?? gatewayState,
          activeSessions,
          hermes,
          rawPayload: {
            _endpoint: endpoint,
            _version: hermes.version,
            _platforms: hermes.platforms,
            ...data,
          },
        };
      } catch {
        continue;
      }
    }

    const latencyMs = Date.now() - startTime;
    return {
      connectionId: config.id,
      status: "offline",
      latencyMs,
      timestamp: new Date().toISOString(),
      error: "All Hermes status endpoints unreachable",
    };
  },
};