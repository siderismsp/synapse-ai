import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { findConnection, resolveApiKey } from "@/lib/config";

export interface HindsightBankStats {
  bankId: string;
  totalNodes: number;
  totalLinks: number;
  totalDocuments: number;
  /** Memory composition by fact type */
  nodesByFactType: { world: number; experience: number; observation: number };
  /** Link breakdown by link type */
  linksByLinkType: Record<string, number>;
  totalObservations: number;
  lastMemoryWriteAt?: string;
  lastConsolidatedAt?: string;
  error?: string;
}

const EMPTY: Omit<HindsightBankStats, "error"> = {
  bankId: "",
  totalNodes: 0,
  totalLinks: 0,
  totalDocuments: 0,
  nodesByFactType: { world: 0, experience: 0, observation: 0 },
  linksByLinkType: {},
  totalObservations: 0,
};

/**
 * GET /api/hindsight/[id]/stats — bank statistics proxy.
 * Fetches <dataplane>/v1/default/banks/<bank>/stats server-side with
 * the connection's API key attached.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse<HindsightBankStats>> {
  await connection();

  const { id } = await params;
  const conn = findConnection(id);
  if (!conn) {
    return NextResponse.json({ ...EMPTY, error: "Connection not found" }, { status: 404 });
  }
  if (conn.type !== "hindsight") {
    return NextResponse.json(
      { ...EMPTY, error: `Connection "${conn.name}" is not a Hindsight node` },
      { status: 400 },
    );
  }

  const bankId =
    req.nextUrl.searchParams.get("bank_id") ??
    (typeof conn.meta?.bankId === "string" ? conn.meta.bankId : null) ??
    "hermes";

  const dataplane = resolveDataplane(conn);
  const apiKey = resolveApiKey(conn);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

  try {
    const url = `${dataplane}/v1/default/banks/${encodeURIComponent(bankId)}/stats`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { headers, signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) {
      return NextResponse.json(
        { ...EMPTY, bankId, error: `Hindsight returned HTTP ${res.status}` },
        { status: 502 },
      );
    }

    const raw = (await res.json()) as {
      bank_id?: string;
      total_nodes?: number;
      total_links?: number;
      total_documents?: number;
      nodes_by_fact_type?: Record<string, number>;
      links_by_link_type?: Record<string, number>;
      total_observations?: number;
      last_memory_write_at?: string;
      last_consolidated_at?: string;
    };

    return NextResponse.json({
      bankId: raw.bank_id ?? bankId,
      totalNodes: raw.total_nodes ?? 0,
      totalLinks: raw.total_links ?? 0,
      totalDocuments: raw.total_documents ?? 0,
      nodesByFactType: {
        world: raw.nodes_by_fact_type?.world ?? 0,
        experience: raw.nodes_by_fact_type?.experience ?? 0,
        observation: raw.nodes_by_fact_type?.observation ?? 0,
      },
      linksByLinkType: raw.links_by_link_type ?? {},
      totalObservations: raw.total_observations ?? 0,
      lastMemoryWriteAt: raw.last_memory_write_at,
      lastConsolidatedAt: raw.last_consolidated_at,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === "AbortError"
          ? "Hindsight stats request timed out (8s)"
          : err.message
        : "Unknown error";
    return NextResponse.json(
      { ...EMPTY, bankId, error: message },
      { status: 502 },
    );
  }
}

/**
 * Resolve the dataplane base URL from the connection.
 * meta.dataplaneUrl wins; otherwise derive from baseUrl by swapping the
 * control-plane port 9999 for the dataplane port 8888 (Hindsight's
 * default layout), falling back to the control-plane URL itself.
 */
export function resolveDataplane(conn: {
  baseUrl: string;
  meta?: Record<string, unknown>;
}): string {
  const metaUrl = conn.meta?.dataplaneUrl;
  if (typeof metaUrl === "string" && metaUrl.length > 0) {
    return metaUrl.replace(/\/+$/, "");
  }
  try {
    const u = new URL(conn.baseUrl);
    if (u.port === "9999") u.port = "8888";
    return u.toString().replace(/\/+$/, "");
  } catch {
    return conn.baseUrl.replace(/\/+$/, "");
  }
}