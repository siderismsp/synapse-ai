import { NextResponse } from "next/server";
import { connection } from "next/server";
import { loadConnections, saveConnections, maskConnection } from "@/lib/config";
import type { MaskedConnection } from "@/lib/types";

export interface TopologyUpdateRequest {
  /** id → saved coordinates from the topology editor */
  positions?: Record<string, { x: number; y: number }>;
  /** Full replacement of the edge list: connection id → target ids */
  connectsTo?: Record<string, string[]>;
}

/**
 * PUT /api/topology — persist topology editor state (node positions and
 * connectsTo edges) back into connections.json.
 */
export async function PUT(
  req: Request,
): Promise<
  NextResponse<{ connections: MaskedConnection[] } | { error: string }>
> {
  await connection();

  try {
    const body = (await req.json()) as TopologyUpdateRequest;
    const connections = loadConnections();

    const positions = body.positions ?? {};
    const connectsTo = body.connectsTo ?? {};

    for (const conn of connections) {
      const pos = positions[conn.id];
      if (
        pos &&
        typeof pos.x === "number" &&
        typeof pos.y === "number" &&
        Number.isFinite(pos.x) &&
        Number.isFinite(pos.y)
      ) {
        conn.position = { x: Math.round(pos.x), y: Math.round(pos.y) };
      }
      if (Array.isArray(connectsTo[conn.id])) {
        // Only allow edges to known connection ids; dedupe; drop self-links
        const valid = new Set(
          connections.map((c) => c.id).filter((id) => id !== conn.id),
        );
        conn.connectsTo = [
          ...new Set(connectsTo[conn.id].filter((id) => valid.has(id))),
        ];
      }
    }

    saveConnections(connections);
    return NextResponse.json({ connections: connections.map(maskConnection) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}