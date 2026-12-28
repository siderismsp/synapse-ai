import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { findConnection, resolveApiKey } from "@/lib/config";

export interface HindsightGraphNode {
  id: string;
  label: string;
  text?: string;
  date?: string;
  context?: string;
  entities?: string;
  color?: string;
}

export interface HindsightGraphEdge {
  id: string;
  source: string;
  target: string;
  linkType?: string;
  weight?: number;
}

export interface HindsightGraphResponse {
  nodes: HindsightGraphNode[];
  edges: HindsightGraphEdge[];
  totalUnits?: number;
  bankId?: string;
  error?: string;
}

const DEFAULT_BANK = "hermes";
const MAX_LIMIT = 200;

/** Normalize one raw node ({ data: {...} } or flat) into our shape */
function normalizeNode(raw: Record<string, unknown>): HindsightGraphNode | null {
  const d = (raw.data as Record<string, unknown>) ?? raw;
  if (typeof d.id !== "string") return null;
  return {
    id: d.id,
    label: typeof d.label === "string" ? d.label : d.id.slice(0, 8),
    text: typeof d.text === "string" ? d.text : undefined,
    date: typeof d.date === "string" ? d.date : undefined,
    context: typeof d.context === "string" ? d.context : undefined,
    entities: typeof d.entities === "string" ? d.entities : undefined,
    color: typeof d.color === "string" ? d.color : undefined,
  };
}

function normalizeEdge(raw: Record<string, unknown>): HindsightGraphEdge | null {
  const d = (raw.data as Record<string, unknown>) ?? raw;
  if (
    typeof d.source !== "string" ||
    typeof d.target !== "string"
  ) {
    return null;
  }
  return {
    id: typeof d.id === "string" ? d.id : `${d.source}-${d.target}`,
    source: d.source,
    target: d.target,
    linkType: typeof d.linkType === "string" ? d.linkType : undefined,
    weight: typeof d.weight === "number" ? d.weight : undefined,
  };
}

/**
 * GET /api/hindsight/[id]/graph — server-side proxy for a Hindsight
 * memory-bank graph. Keeps the API key server-side and shields the
 * browser from CORS.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse<HindsightGraphResponse>> {
  // Request-bound: never prerendered or cached (Cache Components model).
  await connection();

  const { id } = await params;
  const conn = findConnection(id);
  if (!conn) {
    return NextResponse.json(
      { nodes: [], edges: [], error: "Connection not found" },
      { status: 404 },
    );
  }
  if (conn.type !== "hindsight") {
    return NextResponse.json(
      { nodes: [], edges: [], error: `Connection "${conn.name}" is not a Hindsight node` },
      { status: 400 },
    );
  }

  const bankId =
    req.nextUrl.searchParams.get("bank_id") ??
    (typeof conn.meta?.bankId === "string" ? conn.meta.bankId : null) ??
    DEFAULT_BANK;

  const limitParam = Number(req.nextUrl.searchParams.get("limit"));
  const limit = Math.min(
    Number.isFinite(limitParam) && limitParam > 0 ? limitParam : MAX_LIMIT,
    MAX_LIMIT,
  );

  const baseUrl = conn.baseUrl.replace(/\/+$/, "");
  const apiKey = resolveApiKey(conn);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

  try {
    const url = `${baseUrl}/api/graph?bank_id=${encodeURIComponent(bankId)}&limit=${limit}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { headers, signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) {
      return NextResponse.json(
        { nodes: [], edges: [], bankId, error: `Hindsight returned HTTP ${res.status}` },
        { status: 502 },
      );
    }

    const payload = (await res.json()) as {
      nodes?: unknown[];
      edges?: unknown[];
      total_units?: number;
    };

    const nodes = (Array.isArray(payload.nodes) ? payload.nodes : [])
      .map((n) => normalizeNode(n as Record<string, unknown>))
      .filter((n): n is HindsightGraphNode => n !== null);
    const edges = (Array.isArray(payload.edges) ? payload.edges : [])
      .map((e) => normalizeEdge(e as Record<string, unknown>))
      .filter((e): e is HindsightGraphEdge => e !== null);

    return NextResponse.json({
      nodes,
      edges,
      totalUnits: payload.total_units,
      bankId,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === "AbortError"
          ? "Hindsight graph request timed out (8s)"
          : err.message
        : "Unknown error";
    return NextResponse.json(
      { nodes: [], edges: [], bankId, error: message },
      { status: 502 },
    );
  }
}