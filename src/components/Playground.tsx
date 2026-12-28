"use client";

import { useState, useRef, useEffect, useCallback } from "react";
import { useDashboard } from "./DashboardProvider";
import { Trash2, Send, Loader2 } from "lucide-react";
import type { MaskedConnection, ProviderStatusResult } from "@/lib/types";

interface ChatMessage {
  role: "user" | "assistant";
  content: string;
  ttftMs?: number;
  tokensPerSec?: number;
  totalTokens?: number;
}

interface PlaygroundProps {
  connection: MaskedConnection;
  nodeStatus?: ProviderStatusResult;
}

const DEMO_RESPONSE =
  "This is a simulated streaming response from Synapse Demo Mode. Real inference would be forwarded server-side to your provider, keeping API keys out of the browser. Tokens stream in with realistic TTFT and throughput telemetry so you can preview the full Playground experience without any live servers.";

export function Playground({ connection, nodeStatus }: PlaygroundProps) {
  const { demoMode, logActivity } = useDashboard();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>("");
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  // Available models from node status (loaded first, then installed count)
  const availableModels = nodeStatus?.loadedModels?.map((m) => m.id) ?? [];
  const modelOptions =
    availableModels.length > 0 ? availableModels : selectedModel ? [selectedModel] : [];

  useEffect(() => {
    // Reset playground when connection changes
    setMessages([]);
    setInput("");
    setStreaming(false);
    setSelectedModel(availableModels[0] ?? "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connection.id]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  // Cleanup on unmount
  useEffect(() => {
    return () => abortRef.current?.abort();
  }, []);

  const send = useCallback(async () => {
    const prompt = input.trim();
    if (!prompt || streaming) return;

    const userMsg: ChatMessage = { role: "user", content: prompt };
    const history: ChatMessage[] = [...messages, userMsg];
    setMessages(history);
    setInput("");
    setStreaming(true);
    logActivity({
      category: "system",
      connectionId: connection.id,
      nodeLabel: connection.name,
      message: `Playground prompt: ${prompt.length > 50 ? `${prompt.slice(0, 50)}…` : prompt}`,
    });

    // Add empty assistant placeholder for streaming
    const assistantIdx = history.length;
    setMessages([...history, { role: "assistant", content: "" }]);

    if (demoMode) {
      // Simulate smooth streaming with realistic telemetry
      const ttft = 60 + Math.floor(Math.random() * 80);
      const words = DEMO_RESPONSE.split(" ");
      await new Promise((r) => setTimeout(r, ttft));

      let accumulated = "";
      let tokenCount = 0;
      const startStream = Date.now();

      for (let i = 0; i < words.length; i++) {
        accumulated += (i > 0 ? " " : "") + words[i];
        tokenCount++;
        setMessages((prev) => {
          const next = [...prev];
          next[assistantIdx] = { role: "assistant", content: accumulated };
          return next;
        });
        await new Promise((r) => setTimeout(r, 25 + Math.random() * 40));
      }

      const elapsed = Date.now() - startStream;
      const tokensPerSec = Math.round((tokenCount / (elapsed / 1000)) * 10) / 10;
      setMessages((prev) => {
        const next = [...prev];
        next[assistantIdx] = {
          role: "assistant",
          content: accumulated,
          ttftMs: ttft,
          tokensPerSec,
          totalTokens: tokenCount,
        };
        return next;
      });
      setStreaming(false);
      return;
    }

    // Real streaming via /api/chat
    try {
      abortRef.current = new AbortController();
      const res = await fetch("/api/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          connectionId: connection.id,
          model: selectedModel || undefined,
          messages: history.map((m) => ({ role: m.role, content: m.content })),
        }),
        signal: abortRef.current.signal,
      });

      if (!res.ok || !res.body) {
        throw new Error(`HTTP ${res.status}`);
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let accumulated = "";
      let lastTelemetry: {
        ttftMs?: number;
        tokensPerSec?: number;
        totalTokens?: number;
      } = {};

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const chunks = buffer.split("\n\n");
        buffer = chunks.pop() ?? "";

        for (const chunk of chunks) {
          if (!chunk.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(chunk.slice(6));
            if (data.error) {
              throw new Error(data.error);
            }
            if (data.token) {
              accumulated += data.token;
              lastTelemetry = {
                ...lastTelemetry,
                ttftMs: data.ttftMs ?? lastTelemetry.ttftMs,
                totalTokens: data.totalTokens ?? lastTelemetry.totalTokens,
              };
              setMessages((prev) => {
                const next = [...prev];
                next[assistantIdx] = {
                  role: "assistant",
                  content: accumulated,
                  ...lastTelemetry,
                };
                return next;
              });
            }
            if (data.done) {
              lastTelemetry = {
                ...lastTelemetry,
                tokensPerSec: data.tokensPerSec ?? lastTelemetry.tokensPerSec,
                totalTokens: data.totalTokens ?? lastTelemetry.totalTokens,
              };
              setMessages((prev) => {
                const next = [...prev];
                next[assistantIdx] = {
                  role: "assistant",
                  content: accumulated,
                  ...lastTelemetry,
                };
                return next;
              });
            }
          } catch (e) {
            if (e instanceof Error && e.message && !e.message.includes("JSON")) {
              throw e;
            }
          }
        }
      }
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setMessages((prev) => {
        const next = [...prev];
        next[assistantIdx] = {
          role: "assistant",
          content: `Error: ${err instanceof Error ? err.message : "Request failed"}`,
        };
        return next;
      });
    } finally {
      setStreaming(false);
      abortRef.current = null;
    }
  }, [input, streaming, messages, connection.id, selectedModel, demoMode]);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  return (
    <div className="flex flex-col gap-3">
      {/* Model selector + Clear */}
      <div className="flex items-center gap-2">
        {modelOptions.length > 0 && (
          <select
            value={selectedModel}
            onChange={(e) => setSelectedModel(e.target.value)}
            className="flex-1 px-2.5 py-1.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-xs text-gray-300 focus:outline-none focus:border-cyan/40 telemetry"
          >
            {modelOptions.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
          </select>
        )}
        <button
          onClick={() => setMessages([])}
          disabled={messages.length === 0}
          className="flex items-center gap-1 px-2 py-1.5 rounded-md text-[11px] text-gray-500 hover:text-gray-300 hover:bg-white/[0.06] disabled:opacity-40 transition-colors"
          title="Clear conversation"
        >
          <Trash2 size={12} />
          Clear
        </button>
      </div>

      {/* Message list */}
      <div className="flex flex-col gap-2.5 max-h-80 overflow-y-auto custom-scroll rounded-md bg-black/20 border border-white/[0.04] p-3 min-h-[160px]">
        {messages.length === 0 && (
          <div className="flex items-center justify-center h-full text-xs text-gray-600">
            Send a message to start chatting with this provider.
          </div>
        )}
        {messages.map((msg, idx) => (
          <div
            key={idx}
            className={`flex flex-col gap-1 max-w-[90%] ${
              msg.role === "user" ? "self-end items-end" : "self-start items-start"
            }`}
          >
            <div
              className={`px-3 py-2 rounded-lg text-xs leading-relaxed whitespace-pre-wrap ${
                msg.role === "user"
                  ? "bg-cyan/10 text-cyan-100/90 border border-cyan/15"
                  : "bg-white/[0.04] text-gray-300 border border-white/[0.06]"
              }`}
            >
              {msg.content || (streaming && idx === messages.length - 1 ? "…" : "")}
            </div>
            {/* Telemetry stamp under assistant replies */}
            {msg.role === "assistant" && msg.ttftMs !== undefined && (
              <div className="flex items-center gap-2 px-1 text-[9px] telemetry text-gray-600">
                {msg.ttftMs != null && <span>TTFT {msg.ttftMs}ms</span>}
                {msg.tokensPerSec != null && <span>{msg.tokensPerSec} tok/s</span>}
                {msg.totalTokens != null && <span>{msg.totalTokens} tokens</span>}
              </div>
            )}
          </div>
        ))}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="flex items-end gap-2">
        <textarea
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder="Type a message… (Enter to send, Shift+Enter for newline)"
          rows={2}
          disabled={streaming}
          className="flex-1 px-3 py-2 rounded-md bg-white/[0.04] border border-white/[0.08] text-xs text-gray-200 placeholder-gray-600 focus:outline-none focus:border-cyan/40 resize-none disabled:opacity-50"
        />
        <button
          onClick={send}
          disabled={streaming || !input.trim()}
          className="p-2 rounded-md bg-cyan/10 text-cyan hover:bg-cyan/20 disabled:opacity-40 transition-colors"
          title="Send"
        >
          {streaming ? <Loader2 size={14} className="animate-spin" /> : <Send size={14} />}
        </button>
      </div>
    </div>
  );
}