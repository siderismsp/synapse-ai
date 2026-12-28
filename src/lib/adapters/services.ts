import type { ConnectionConfig, ProviderAdapter, ProviderStatusResult } from "../types";
import { checkAllEndpoints } from "./services-check";

/**
 * Services watchlist adapter (read-only).
 * Polls every configured endpoint in parallel with a 3s timeout each.
 * The node is "online" when at least one endpoint is reachable,
 * "degraded" when some are down, "offline" when none respond.
 */
export const servicesAdapter: ProviderAdapter = {
  type: "services",

  async getStatus(config: ConnectionConfig): Promise<ProviderStatusResult> {
    const startTime = Date.now();
    const endpoints = config.endpoints ?? [];

    if (endpoints.length === 0) {
      return {
        connectionId: config.id,
        status: "degraded",
        latencyMs: 0,
        timestamp: new Date().toISOString(),
        services: { endpoints: [] },
        error: "No endpoints configured",
      };
    }

    const results = await checkAllEndpoints(endpoints);
    const up = results.filter((r) => r.status !== "red").length;

    // Report the slowest reachable endpoint as the card's latency signal
    const reachable = results.filter((r) => r.latencyMs != null);
    const latencyMs =
      reachable.length > 0
        ? Math.max(...reachable.map((r) => r.latencyMs as number))
        : Date.now() - startTime;

    const status: ProviderStatusResult["status"] =
      up === results.length ? "online" : up > 0 ? "degraded" : "offline";

    return {
      connectionId: config.id,
      status,
      latencyMs,
      timestamp: new Date().toISOString(),
      services: { endpoints: results },
    };
  },
};