import { NextResponse } from "next/server";
import { connection } from "next/server";
import { loadConnections, saveConnections, maskConnection } from "@/lib/config";
import type { MaskedConnection } from "@/lib/types";

export interface CardOrderRequest {
  /** Full ordered list of connection ids as they should appear in the grid */
  order: string[];
}

/**
 * PUT /api/cards/order — persist dashboard card order by reordering
 * connections.json in place (unknown ids are dropped; new connections
 * missing from the order are appended at the end).
 */
export async function PUT(
  req: Request,
): Promise<
  NextResponse<{ connections: MaskedConnection[] } | { error: string }>
> {
  await connection();

  try {
    const body = (await req.json()) as CardOrderRequest;
    if (!Array.isArray(body.order)) {
      return NextResponse.json({ error: "order must be an array of ids" }, { status: 400 });
    }

    const connections = loadConnections();
    const byId = new Map(connections.map((c) => [c.id, c]));

    const reordered: typeof connections = [];
    const seen = new Set<string>();
    for (const id of body.order) {
      const conn = byId.get(id);
      if (conn && !seen.has(id)) {
        reordered.push(conn);
        seen.add(id);
      }
    }
    // Keep connections that weren't in the submitted order (e.g. just added)
    for (const conn of connections) {
      if (!seen.has(conn.id)) reordered.push(conn);
    }

    saveConnections(reordered);
    return NextResponse.json({ connections: reordered.map(maskConnection) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}