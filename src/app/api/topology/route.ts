import { NextResponse } from "next/server";
import fs from "fs";
import path from "path";
import { connection } from "next/server";
import { loadConnections, saveConnections, maskConnection } from "@/lib/config";
import type { MaskedConnection } from "@/lib/types";

export interface StoredEdge {
  id: string;
  source: string;
  target: string;
  sourceHandle: string | null;
  targetHandle: string | null;
}

export interface TopologyState {
  positions?: Record<string, { x: number; y: number }>;
  edges?: StoredEdge[];
}

export interface TopologyUpdateRequest extends TopologyState {
  /** Full replacement of the edge list: connection id → target ids */
  connectsTo?: Record<string, string[]>;
}

const DATA_DIR = path.join(process.cwd(), "data");
const TOPOLOGY_FILE = path.join(DATA_DIR, "topology.json");

/** Read the persisted topology edge/position state (null when never saved) */
export function loadTopologyState(): TopologyState | null {
  try {
    if (!fs.existsSync(TOPOLOGY_FILE)) return null;
    const parsed = JSON.parse(fs.readFileSync(TOPOLOGY_FILE, "utf-8")) as unknown;
    if (parsed && typeof parsed === "object") return parsed as TopologyState;
  } catch {
    // non-critical
  }
  return null;
}

function saveTopologyState(state: TopologyState): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.writeFileSync(TOPOLOGY_FILE, JSON.stringify(state, null, 2), "utf-8");
}

/**
 * GET /api/topology — return the persisted topology state (node positions
 * and the full saved edge list). `edges` is undefined when nothing has been
 * saved yet, so clients can distinguish "never configured" from "empty list".
 */
export async function GET(): Promise<
  NextResponse<
    | {
        edges?: StoredEdge[];
        positions?: Record<string, { x: number; y: number }>;
      }
    | { error: string }
  >
> {
  await connection();
  try {
    const state = loadTopologyState();
    if (!state) {
      return NextResponse.json({});
    }
    return NextResponse.json({
      ...(state.edges !== undefined && { edges: state.edges }),
      ...(state.positions !== undefined && { positions: state.positions }),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/**
 * PUT /api/topology — persist topology editor state (node positions AND the
 * full edge list) back into disk (data/topology.json + connections.json).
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
    const ids = new Set(connections.map((c) => c.id));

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
        const valid = new Set([...ids].filter((id) => id !== conn.id));
        conn.connectsTo = [
          ...new Set(connectsTo[conn.id].filter((id) => valid.has(id))),
        ];
      }
    }

    saveConnections(connections);

    // Persist the full edge list (id/source/target/handles) + positions.
    // Validate endpoints against known connections but preserve the exact
    // list — never drop or reorder valid user edges. When the PUT omits
    // `edges`, keep whatever was saved before.
    const edges: StoredEdge[] | undefined = Array.isArray(body.edges)
      ? body.edges
          .filter(
            (e) =>
              e &&
              typeof e.id === "string" &&
              typeof e.source === "string" &&
              typeof e.target === "string" &&
              ids.has(e.source) &&
              ids.has(e.target),
          )
          .map((e) => ({
            id: e.id,
            source: e.source,
            target: e.target,
            sourceHandle: e.sourceHandle ?? null,
            targetHandle: e.targetHandle ?? null,
          }))
      : loadTopologyState()?.edges;

    const state: TopologyState = { positions, edges };
    saveTopologyState(state);

    return NextResponse.json({ connections: connections.map(maskConnection) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}