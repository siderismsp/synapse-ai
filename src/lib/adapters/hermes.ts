import type {
  ProviderAdapter,
  ProviderStatusResult,
  ConnectionConfig,
} from "../types";
import { resolveApiKey } from "../config";

/**
 * Hermes Agent Gateway adapter.
 * Polls health/status endpoint for active sessions and gateway status.
 * Gracefully handles varying schemas.
 */
export const hermesAdapter: ProviderAdapter = {
  type: "hermes",

  async getStatus(config: ConnectionConfig): Promise<ProviderStatusResult> {
    const startTime = Date.now();
    const baseUrl = config.baseUrl.replace(/\/+$/, "");
    const apiKey = resolveApiKey(config);

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    try {
      // Try common health/status endpoints
      const endpoints = ["/health", "/status", "/api/health", "/api/status"];
      let data: Record<string, unknown> | null = null;
      let httpStatus: number | undefined;

      for (const endpoint of endpoints) {
        try {
          const controller = new AbortController();
          const timeout = setTimeout(() => controller.abort(), 2000);
          const res = await fetch(`${baseUrl}${endpoint}`, {
            headers,
            signal: controller.signal,
          });
          clearTimeout(timeout);
          httpStatus = res.status;

          if (res.ok) {
            data = await res.json();
            break;
          }
        } catch {
          // Try next endpoint
        }
      }

      const latencyMs = Date.now() - startTime;

      if (!data) {
        return {
          connectionId: config.id,
          status: httpStatus
            ? "degraded"
            : "offline",
          latencyMs,
          timestamp: new Date().toISOString(),
          httpStatus,
          error: httpStatus
            ? `All health endpoints returned errors (last: HTTP ${httpStatus})`
            : "No health endpoints reachable",
        };
      }

      // Gracefully extract fields from varying schemas
      const activeSessions =
        data.active_sessions ??
        data.activeSessions ??
        data.sessions ??
        undefined;

      // Hermes-style /api/status: gateway_state + components payload
      const comps = data.components as
        | Record<string, Record<string, unknown>>
        | undefined;
      const version =
        typeof data.version === "string" ? data.version : undefined;
      const platformsRaw = comps?.platforms;
      const platforms =
        platformsRaw && typeof platformsRaw.configured === "number"
          ? {
              configured: platformsRaw.configured,
              connected:
                typeof platformsRaw.connected === "number"
                  ? platformsRaw.connected
                  : 0,
            }
          : undefined;

      const gatewayStatus =
        data.status ??
        data.gateway_status ??
        data.state ??
        (typeof data.gateway_state === "string" ? data.gateway_state : undefined) ??
        (typeof comps?.gateway?.state === "string"
          ? (comps.gateway.state as string)
          : undefined);

      return {
        connectionId: config.id,
        status: "online",
        latencyMs,
        timestamp: new Date().toISOString(),
        activeSessions:
          typeof activeSessions === "number" ? activeSessions : undefined,
        gatewayStatus: typeof gatewayStatus === "string" ? gatewayStatus : undefined,
        rawPayload: { ...data, _version: version, _platforms: platforms },
      };
    } catch (err) {
      const latencyMs = Date.now() - startTime;
      const message = err instanceof Error ? err.message : "Unknown error";
      return {
        connectionId: config.id,
        status: "offline",
        latencyMs,
        timestamp: new Date().toISOString(),
        error: message,
      };
    }
  },
};