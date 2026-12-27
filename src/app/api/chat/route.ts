import { NextRequest } from "next/server";
import { findConnection, resolveApiKey } from "@/lib/config";

interface ChatMessage {
  role: "user" | "assistant" | "system";
  content: string;
}

/**
 * POST /api/chat — server-side streaming chat proxy.
 * Forwards to the provider's /v1/chat/completions (openai-compat, openrouter)
 * or /api/chat (ollama), keeping API keys hidden from the browser.
 *
 * Streams SSE chunks back to the client in a normalized format:
 *   data: {"ttftMs":123,"token":"...","done":false,"totalTokens":4}
 */
export async function POST(req: NextRequest): Promise<Response> {
  let body: {
    connectionId?: string;
    model?: string;
    messages?: ChatMessage[];
  };

  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  if (!body.connectionId || !body.messages?.length) {
    return Response.json(
      { error: "connectionId and messages are required" },
      { status: 400 },
    );
  }

  const connection = findConnection(body.connectionId);
  if (!connection) {
    return Response.json({ error: "Connection not found" }, { status: 404 });
  }

  const supportedTypes = ["openai-compat", "ollama", "openrouter"];
  if (!supportedTypes.includes(connection.type)) {
    return Response.json(
      { error: `Provider type "${connection.type}" does not support chat` },
      { status: 400 },
    );
  }

  const baseUrl = connection.baseUrl.replace(/\/+$/, "");
  const apiKey = resolveApiKey(connection);
  const encoder = new TextEncoder();
  const startTime = Date.now();
  let ttftMs: number | undefined;
  let totalTokens = 0;

  const stream = new ReadableStream({
    async start(controller) {
      const send = (data: Record<string, unknown>) => {
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify(data)}\n\n`),
        );
      };

      try {
        if (connection.type === "ollama") {
          // Ollama native /api/chat streaming
          const res = await fetch(`${baseUrl}/api/chat`, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              model: body.model,
              messages: body.messages,
              stream: true,
            }),
          });

          if (!res.ok || !res.body) {
            send({ error: `HTTP ${res.status}: ${res.statusText}`, done: true });
            controller.close();
            return;
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";

            for (const line of lines) {
              if (!line.trim()) continue;
              try {
                const parsed = JSON.parse(line);
                const content = parsed.message?.content ?? "";
                if (content) {
                  if (ttftMs === undefined) ttftMs = Date.now() - startTime;
                  totalTokens += 1;
                  send({ ttftMs, token: content, done: false, totalTokens });
                }
                if (parsed.done) {
                  send({
                    ttftMs,
                    done: true,
                    totalTokens: parsed.eval_count ?? totalTokens,
                    tokensPerSec:
                      ttftMs !== undefined && parsed.eval_count
                        ? Math.round(
                            (parsed.eval_count /
                              ((Date.now() - startTime - ttftMs) / 1000)) *
                              10,
                          ) / 10
                        : undefined,
                  });
                }
              } catch {
                // skip malformed lines
              }
            }
          }
        } else {
          // OpenAI-compatible (includes OpenRouter)
          const headers: Record<string, string> = {
            "Content-Type": "application/json",
          };
          if (apiKey) {
            headers["Authorization"] = `Bearer ${apiKey}`;
          }

          const res = await fetch(`${baseUrl}/v1/chat/completions`, {
            method: "POST",
            headers,
            body: JSON.stringify({
              model: body.model,
              messages: body.messages,
              stream: true,
            }),
          });

          if (!res.ok || !res.body) {
            send({ error: `HTTP ${res.status}: ${res.statusText}`, done: true });
            controller.close();
            return;
          }

          const reader = res.body.getReader();
          const decoder = new TextDecoder();
          let buffer = "";

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;

            buffer += decoder.decode(value, { stream: true });
            const lines = buffer.split("\n");
            buffer = lines.pop() ?? "";

            for (const line of lines) {
              if (!line.startsWith("data: ")) continue;
              const payload = line.slice(6);
              if (payload === "[DONE]") {
                send({ ttftMs, done: true, totalTokens });
                continue;
              }
              try {
                const parsed = JSON.parse(payload);
                const content = parsed.choices?.[0]?.delta?.content ?? "";
                if (content) {
                  if (ttftMs === undefined) ttftMs = Date.now() - startTime;
                  totalTokens++;
                  send({ ttftMs, token: content, done: false, totalTokens });
                }
                const usage = parsed.usage;
                if (usage?.completion_tokens) {
                  totalTokens = usage.completion_tokens;
                }
              } catch {
                // skip malformed chunks
              }
            }
          }
        }
      } catch (err) {
        send({
          error: err instanceof Error ? err.message : "Stream failed",
          done: true,
        });
      } finally {
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache",
      Connection: "keep-alive",
    },
  });
}