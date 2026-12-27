import type {
  ProviderAdapter,
  ProviderStatusResult,
  ConnectionConfig,
  CreditInfo,
} from "../types";
import { resolveApiKey } from "../config";

/**
 * OpenRouter adapter.
 * Polls GET /key for key-scoped spend and GET /credits for account-wide balance.
 * Gracefully falls back to key-only stats if /credits returns 403.
 */
export const openrouterAdapter: ProviderAdapter = {
  type: "openrouter",

  async getStatus(config: ConnectionConfig): Promise<ProviderStatusResult> {
    const startTime = Date.now();
    const baseUrl = config.baseUrl.replace(/\/+$/, "");
    const apiKey = resolveApiKey(config);

    if (!apiKey) {
      return {
        connectionId: config.id,
        status: "degraded",
        latencyMs: 0,
        timestamp: new Date().toISOString(),
        error: "No API key configured for OpenRouter",
      };
    }

    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    };

    let credits: CreditInfo = {};
    let keyFetched = false;
    let creditsFetched = false;

    try {
      // Poll /key for key-scoped stats
      const keyController = new AbortController();
      const keyTimeout = setTimeout(() => keyController.abort(), 3000);
      const keyRes = await fetch(`${baseUrl}/key`, {
        headers,
        signal: keyController.signal,
      });
      clearTimeout(keyTimeout);

      if (keyRes.ok) {
        const keyData = await keyRes.json();
        const data = keyData.data ?? keyData;
        credits = {
          ...credits,
          usage: data.usage,
          usageDaily: data.usage_daily,
          usageWeekly: data.usage_weekly,
          usageMonthly: data.usage_monthly,
          limit: data.limit,
          limitRemaining: data.limit_remaining,
        };
        keyFetched = true;
      }

      // Poll /credits for account-wide balance
      try {
        const creditsController = new AbortController();
        const creditsTimeout = setTimeout(
          () => creditsController.abort(),
          3000,
        );
        const creditsRes = await fetch(`${baseUrl}/credits`, {
          headers,
          signal: creditsController.signal,
        });
        clearTimeout(creditsTimeout);

        if (creditsRes.ok) {
          const creditsData = await creditsRes.json();
          const data = creditsData.data ?? creditsData;
          credits = {
            ...credits,
            totalCredits: data.total_credits,
            totalUsage: data.total_usage,
            balance:
              data.total_credits != null && data.total_usage != null
                ? data.total_credits - data.total_usage
                : undefined,
          };
          creditsFetched = true;
        }
        // 403 is expected for scoped keys — graceful fallback
      } catch {
        // Ignore credits fetch failure, use key-only stats
      }

      const latencyMs = Date.now() - startTime;

      if (!keyFetched) {
        return {
          connectionId: config.id,
          status: "degraded",
          latencyMs,
          timestamp: new Date().toISOString(),
          error: "Failed to fetch OpenRouter key stats",
        };
      }

      return {
        connectionId: config.id,
        status: "online",
        latencyMs,
        timestamp: new Date().toISOString(),
        credits,
        rawPayload: { keyFetched, creditsFetched },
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