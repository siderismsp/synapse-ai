import type {
  ProviderAdapter,
  ProviderStatusResult,
  ConnectionConfig,
  LoadedModel,
  UnloadModelResponse,
} from "../types";

/**
 * Ollama adapter.
 * Polls /api/ps for loaded models (with VRAM), /api/tags for installed count.
 * Supports unload via POST /api/generate with keep_alive: 0.
 */
export const ollamaAdapter: ProviderAdapter = {
  type: "ollama",

  async getStatus(config: ConnectionConfig): Promise<ProviderStatusResult> {
    const startTime = Date.now();
    const baseUrl = config.baseUrl.replace(/\/+$/, "");

    try {
      // Poll /api/ps for loaded models
      const psController = new AbortController();
      const psTimeout = setTimeout(() => psController.abort(), 3000);
      const psRes = await fetch(`${baseUrl}/api/ps`, {
        signal: psController.signal,
      });
      clearTimeout(psTimeout);

      const latencyMs = Date.now() - startTime;

      if (!psRes.ok) {
        return {
          connectionId: config.id,
          status: "degraded",
          latencyMs,
          timestamp: new Date().toISOString(),
          httpStatus: psRes.status,
          error: `HTTP ${psRes.status}: ${psRes.statusText}`,
        };
      }

      const psData = await psRes.json();
      const loadedModels: LoadedModel[] = (psData.models ?? []).map(
        (m: {
          name?: string;
          model?: string;
          size?: number;
          size_vram?: number;
          details?: { parameter_size?: string };
        }) => ({
          id: m.name ?? m.model ?? "unknown",
          sizeVram: m.size_vram ?? undefined,
          size: m.size ?? undefined,
        }),
      );

      // Also get total installed count from /api/tags
      let totalModelsInstalled: number | undefined;
      try {
        const tagsController = new AbortController();
        const tagsTimeout = setTimeout(() => tagsController.abort(), 2000);
        const tagsRes = await fetch(`${baseUrl}/api/tags`, {
          signal: tagsController.signal,
        });
        clearTimeout(tagsTimeout);
        if (tagsRes.ok) {
          const tagsData = await tagsRes.json();
          totalModelsInstalled = (tagsData.models ?? []).length;
        }
      } catch {
        // Non-critical, ignore
      }

      return {
        connectionId: config.id,
        status: "online",
        latencyMs,
        timestamp: new Date().toISOString(),
        loadedModels,
        totalModelsInstalled,
        rawPayload: psData,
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

  async unloadModel(
    config: ConnectionConfig,
    model: string,
  ): Promise<UnloadModelResponse> {
    const baseUrl = config.baseUrl.replace(/\/+$/, "");

    try {
      const res = await fetch(`${baseUrl}/api/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model,
          keep_alive: 0,
        }),
      });

      if (!res.ok) {
        return {
          success: false,
          connectionId: config.id,
          model,
          error: `HTTP ${res.status}: ${res.statusText}`,
        };
      }

      // Drain the response body
      await res.text();

      return {
        success: true,
        connectionId: config.id,
        model,
      };
    } catch (err) {
      return {
        success: false,
        connectionId: config.id,
        model,
        error: err instanceof Error ? err.message : "Unknown error",
      };
    }
  },
};