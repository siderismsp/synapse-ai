import type {
  ProviderAdapter,
  ProviderStatusResult,
  ConnectionConfig,
  InferenceTestResponse,
  LoadedModel,
} from "../types";
import { resolveApiKey } from "../config";

/**
 * OpenAI-Compatible / Local Engine adapter.
 * Covers: Strata, llama-server, vLLM, LM Studio, LocalAI.
 * Polls /v1/models with optional Bearer auth.
 */
export const openaiCompatAdapter: ProviderAdapter = {
  type: "openai-compat",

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

      const res = await fetch(`${baseUrl}/v1/models`, {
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
      const models: LoadedModel[] = (data.data ?? []).map(
        (m: { id?: string; context_length?: number; max_model_len?: number; architecture?: { modalities?: string[] } }) => ({
          id: m.id ?? "unknown",
          contextLength: m.context_length ?? m.max_model_len ?? undefined,
          modalities: m.architecture?.modalities ?? undefined,
        }),
      );

      return {
        connectionId: config.id,
        status: "online",
        latencyMs,
        timestamp: new Date().toISOString(),
        loadedModels: models,
        totalModelsInstalled: models.length,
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

  async testInference(
    config: ConnectionConfig,
    model?: string,
    prompt?: string,
  ): Promise<InferenceTestResponse> {
    const baseUrl = config.baseUrl.replace(/\/+$/, "");
    const apiKey = resolveApiKey(config);
    const testPrompt = prompt ?? "Hello";
    const testModel = model;

    const headers: Record<string, string> = {
      "Content-Type": "application/json",
    };
    if (apiKey) {
      headers["Authorization"] = `Bearer ${apiKey}`;
    }

    const body: Record<string, unknown> = {
      messages: [{ role: "user", content: testPrompt }],
      max_tokens: 16,
      stream: true,
    };
    if (testModel) {
      body.model = testModel;
    }

    try {
      const startTime = Date.now();
      const res = await fetch(`${baseUrl}/v1/chat/completions`, {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      });

      if (!res.ok) {
        return {
          success: false,
          connectionId: config.id,
          error: `HTTP ${res.status}: ${res.statusText}`,
        };
      }

      const reader = res.body?.getReader();
      if (!reader) {
        return {
          success: false,
          connectionId: config.id,
          error: "No response body",
        };
      }

      const decoder = new TextDecoder();
      let ttftMs: number | undefined;
      let tokenCount = 0;
      let firstTokenTime: number | undefined;
      let fullText = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split("\n").filter((l) => l.startsWith("data: "));

        for (const line of lines) {
          const payload = line.slice(6);
          if (payload === "[DONE]") continue;

          try {
            const parsed = JSON.parse(payload);
            const content = parsed.choices?.[0]?.delta?.content;
            if (content) {
              if (!firstTokenTime) {
                firstTokenTime = Date.now();
                ttftMs = firstTokenTime - startTime;
              }
              tokenCount++;
              fullText += content;
            }
          } catch {
            // Skip malformed chunks
          }
        }
      }

      const endTime = Date.now();
      const totalMs = endTime - startTime;
      const tokensPerSec =
        tokenCount > 0 && ttftMs
          ? Math.round((tokenCount / ((totalMs - ttftMs) / 1000)) * 10) / 10
          : undefined;

      return {
        success: true,
        connectionId: config.id,
        model: testModel,
        ttftMs,
        tokensPerSec,
        totalTokens: tokenCount,
        responseText: fullText,
      };
    } catch (err) {
      return {
        success: false,
        connectionId: config.id,
        error: err instanceof Error ? err.message : "Unknown error",
      };
    }
  },
};