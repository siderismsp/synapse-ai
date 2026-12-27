import type {
  ProviderAdapter,
  ProviderStatusResult,
  ConnectionConfig,
  GpuInfo,
} from "../types";
import { resolveApiKey } from "../config";

/**
 * GPU Node adapter.
 * Polls a remote (or local) gpu-agent.py endpoint at GET /gpu.
 * Returns per-GPU metrics: utilization, VRAM, temp, power, fan, processes.
 */
export const gpuNodeAdapter: ProviderAdapter = {
  type: "gpu-node",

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
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 3000);

      const res = await fetch(`${baseUrl}/gpu`, {
        headers,
        signal: controller.signal,
      });
      clearTimeout(timeout);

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

      const data = await res.json();
      const gpus: GpuInfo[] = data.gpus ?? [];

      if (gpus.length === 0) {
        return {
          connectionId: config.id,
          status: "degraded",
          latencyMs,
          timestamp: new Date().toISOString(),
          error: "No GPU data returned",
        };
      }

      return {
        connectionId: config.id,
        status: "online",
        latencyMs,
        timestamp: new Date().toISOString(),
        gpus,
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