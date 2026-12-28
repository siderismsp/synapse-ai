import type {
  ProviderAdapter,
  ProviderStatusResult,
  ConnectionConfig,
} from "../types";
import { resolveApiKey } from "../config";

/**
 * Custom JSON Endpoint adapter.
 * Polls any user-supplied JSON URL (with optional Bearer auth), extracts the
 * configured cardMetrics paths safely, and passes the raw payload through so
 * the client card can render the sparkline stat, stat strip, and pill list.
 * Self-signed LAN certificates are tolerated (local control plane).
 */
export const customJsonAdapter: ProviderAdapter = {
  type: "custom-json",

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

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);

      let res: Response;
      try {
        res = await fetch(baseUrl, { headers, signal: controller.signal });
      } finally {
        clearTimeout(timeout);
      }
      const latencyMs = Date.now() - startTime;

      if (!res.ok) {
        return {
          connectionId: config.id,
          status: "degraded",
          latencyMs,
          timestamp: new Date().toISOString(),
          httpStatus: res.status,
          error: `HTTP ${res.status}: ${res.statusText}`,
        };
      }

      let data: unknown;
      try {
        data = await res.json();
      } catch {
        return {
          connectionId: config.id,
          status: "degraded",
          latencyMs,
          timestamp: new Date().toISOString(),
          httpStatus: res.status,
          error: "Response is not valid JSON",
        };
      }

      return {
        connectionId: config.id,
        status: "online",
        latencyMs,
        timestamp: new Date().toISOString(),
        cardMetrics: config.cardMetrics,
        rawPayload: data,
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