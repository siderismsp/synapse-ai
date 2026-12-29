import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import {
  loadConnections,
  saveConnections,
  maskConnection,
} from "@/lib/config";
import type {
  ConnectionConfig,
  ConnectionCreateRequest,
  ConnectionUpdateRequest,
  MaskedConnection,
} from "@/lib/types";

/** GET /api/connections — list all connections with masked keys */
export async function GET(): Promise<
  NextResponse<{ connections: MaskedConnection[] }>
> {
  // Mark as request-bound so this is never prerendered or cached at build
  // time (the Cache Components equivalent of force-dynamic).
  await connection();

  const connections = loadConnections();
  const masked = connections.map(maskConnection);
  return NextResponse.json({ connections: masked });
}

/** POST /api/connections — create a new connection */
export async function POST(
  req: NextRequest,
): Promise<NextResponse<{ connection: MaskedConnection } | { error: string }>> {
  try {
    const body: ConnectionCreateRequest = await req.json();

    // Validate required fields (services watchlists are endpoint-driven;
    // empty baseUrl is acceptable for them)
    if (!body.name || !body.type || (!body.baseUrl && body.type !== "services")) {
      return NextResponse.json(
        { error: "Missing required fields: name, type, baseUrl" },
        { status: 400 },
      );
    }

    const connections = loadConnections();

    // Generate unique ID (deterministic per name for services so the empty
    // baseUrl doesn't affect identity; timestamp suffix only when needed)
    const slug = body.name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    let id = slug;
    if (connections.some((c) => c.id === id)) {
      id = `${slug}-${Date.now().toString(36)}`;
    }

    // Check for duplicate ID
    if (connections.some((c) => c.id === id)) {
      return NextResponse.json(
        { error: "A connection with a similar name already exists" },
        { status: 409 },
      );
    }

    const newConnection: ConnectionConfig = {
      id,
      name: body.name,
      type: body.type,
      baseUrl: body.baseUrl,
      apiKeyRef: body.apiKeyRef ?? null,
      enabled: true,
      category: body.category ?? "generic",
      webUiUrl: body.webUiUrl ?? null,
      ...(typeof body.icon === "string" && body.icon.trim() && { icon: body.icon.trim() }),
      connectsTo: body.connectsTo ?? [],
      ...(typeof body.memoryType === "string" && { memoryType: body.memoryType }),
      ...(Array.isArray(body.endpoints) && { endpoints: body.endpoints }),
      ...(body.cardMetrics !== undefined && { cardMetrics: body.cardMetrics }),
      meta: body.meta ?? {},
    };

    connections.push(newConnection);
    saveConnections(connections);

    return NextResponse.json({ connection: maskConnection(newConnection) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}