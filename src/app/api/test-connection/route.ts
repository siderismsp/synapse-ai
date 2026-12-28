import { NextRequest, NextResponse } from "next/server";
import { getAdapter } from "@/lib/adapters/registry";
import type {
  ConnectionConfig,
  ProviderStatusResult,
  ProviderType,
} from "@/lib/types";

export interface TestConnectionResponse {
  ok: boolean;
  latencyMs: number;
  /** Human-readable summary, e.g. "2 models loaded, 4 installed" or "2 GPUs" */
  summary?: string;
  error?: string;
}

const PROVIDER_TYPES: ProviderType[] = [
  "openai-compat",
  "ollama",
  "openrouter",
  "hermes",
  "hindsight",
  "gpu-node",
  "proxmox",
  "services",
  "custom-json",
  "generic",
];

/** Build a one-line human summary from a status probe result */
function summarize(result: ProviderStatusResult): string {
  const parts: string[] = [];
  if (result.loadedModels) {
    parts.push(
      `${result.loadedModels.length} model${result.loadedModels.length === 1 ? "" : "s"} loaded`,
    );
  }
  if (typeof result.totalModelsInstalled === "number") {
    parts.push(`${result.totalModelsInstalled} installed`);
  }
  if (result.services) {
    const up = result.services.endpoints.filter((e) => e.status !== "red").length;
    parts.push(
      `${up}/${result.services.endpoints.length} endpoints up`,
    );
  }
  if (result.gpus) {
    parts.push(`${result.gpus.length} GPU${result.gpus.length === 1 ? "" : "s"}`);
  }
  if (result.credits?.balance !== undefined) {
    parts.push(`balance $${result.credits.balance.toFixed(2)}`);
  }
  if (typeof result.activeSessions === "number") {
    parts.push(
      `${result.activeSessions} active session${result.activeSessions === 1 ? "" : "s"}`,
    );
  }
  if (result.banks) {
    parts.push(`${result.banks.length} bank${result.banks.length === 1 ? "" : "s"}`);
  }
  if (result.proxmox) {
    const px = result.proxmox;
    const running =
      px.vms.filter((g) => g.status === "running").length +
      px.lxcs.filter((g) => g.status === "running").length;
    parts.push(`node ${px.nodeName}, ${running} guests running`);
  }
  if (result.rawPayload != null && typeof result.rawPayload === "object" && !Array.isArray(result.rawPayload)) {
    parts.push(`${Object.keys(result.rawPayload as object).length} JSON fields`);
  }
  if (result.httpStatus) {
    parts.push(`HTTP ${result.httpStatus}`);
  }
  return parts.length > 0 ? parts.join(", ") : "reachable";
}

/**
 * POST /api/test-connection — probe a single unsaved connection payload.
 * Used by the Initial Setup workflow before a connection is persisted.
 */
export async function POST(
  req: NextRequest,
): Promise<NextResponse<TestConnectionResponse>> {
  try {
    const body = await req.json();

    if (!body.type || !PROVIDER_TYPES.includes(body.type)) {
      return NextResponse.json({
        ok: false,
        latencyMs: 0,
        error: `Unknown or missing provider type: ${body.type ?? "(none)"}`,
      });
    }
    if (!body.baseUrl && body.type !== "services") {
      return NextResponse.json({
        ok: false,
        latencyMs: 0,
        error: "baseUrl is required",
      });
    }
    const probe: ConnectionConfig = {
      id: "__test__",
      name: body.name || "Test",
      type: body.type,
      baseUrl: String(body.baseUrl ?? ""),
      apiKeyRef: body.apiKeyRef ?? null,
      enabled: true,
      category: body.category ?? "generic",
      webUiUrl: null,
      connectsTo: [],
      ...(Array.isArray(body.endpoints) && { endpoints: body.endpoints }),
      meta: {},
    };

    const adapter = getAdapter(probe.type);

    const started = performance.now();
    const result = await adapter.getStatus(probe);

    if (result.status === "offline" || result.error) {
      return NextResponse.json({
        ok: false,
        latencyMs: Math.round(result.latencyMs),
        error: result.error ?? `Node unreachable (${result.status})`,
      });
    }

    return NextResponse.json({
      ok: true,
      latencyMs: Math.round(result.latencyMs),
      summary: summarize(result),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, latencyMs: 0, error: message });
  }
}