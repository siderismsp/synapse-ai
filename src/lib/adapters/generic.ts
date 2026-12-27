import type {
  ProviderAdapter,
  ProviderStatusResult,
  ConnectionConfig,
} from "../types";
import { resolveApiKey } from "../config";

/**
 * Generic HTTP / WebUI adapter.
 * Configurable health URL + status code + latency check.
 * For Open WebUI, NocoDB, ComfyUI, etc.
 */
export const genericAdapter: ProviderAdapter = {
  type: "generic",

  async getStatus(config: ConnectionConfig): Promise<ProviderStatusResult> {
    const startTime = Date.now();
    const baseUrl = config.baseUrl.replace(/\/+$/, "");
    const apiKey = resolveApiKey(config);

    const headers: Record<string, string> = {};
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);
      const res = await fetch(baseUrl, {
        headers,
        signal: controller.signal,
      });
      clearTimeout(timeout);

      const latencyMs = Date.now() - startTime;

      // Consider 2xx-3xx as online
      const status = res.ok ? "online" : "degraded";

      return {
        connectionId: config.id,
        status,
        latencyMs,
        timestamp: new Date().toISOString(),
        httpStatus: res.status,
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