import { NextRequest, NextResponse } from "next/server";
import { loadConnections, saveConnections, maskConnection } from "@/lib/config";
import type {
  ConnectionUpdateRequest,
  MaskedConnection,
} from "@/lib/types";

/** PATCH /api/connections/[id] — update a connection */
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<
  NextResponse<{ connection: MaskedConnection } | { error: string }>
> {
  const { id } = await params;
  const connections = loadConnections();
  const index = connections.findIndex((c) => c.id === id);

  if (index === -1) {
    return NextResponse.json(
      { error: "Connection not found" },
      { status: 404 },
    );
  }

  try {
    const body: ConnectionUpdateRequest = await req.json();
    const existing = connections[index];

    // Merge updates (never allow changing the ID)
    const updated = {
      ...existing,
      ...(body.name !== undefined && { name: body.name }),
      ...(body.type !== undefined && { type: body.type }),
      ...(body.baseUrl !== undefined && { baseUrl: body.baseUrl }),
      ...(body.apiKeyRef !== undefined && { apiKeyRef: body.apiKeyRef }),
      ...(body.enabled !== undefined && { enabled: body.enabled }),
      ...(body.category !== undefined && { category: body.category }),
      ...(body.webUiUrl !== undefined && { webUiUrl: body.webUiUrl }),
      ...(body.icon !== undefined && { icon: body.icon?.trim() || null }),
      ...(body.connectsTo !== undefined && { connectsTo: body.connectsTo }),
      ...(body.memoryType !== undefined && { memoryType: body.memoryType }),
      ...(Array.isArray(body.endpoints) && { endpoints: body.endpoints }),
      ...(body.cardMetrics !== undefined && { cardMetrics: body.cardMetrics }),
      ...(body.meta !== undefined && { meta: { ...existing.meta, ...body.meta } }),
    };

    connections[index] = updated;
    saveConnections(connections);

    return NextResponse.json({ connection: maskConnection(updated) });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}

/** DELETE /api/connections/[id] — remove a connection */
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse<{ success: boolean } | { error: string }>> {
  const { id } = await params;
  const connections = loadConnections();
  const index = connections.findIndex((c) => c.id === id);

  if (index === -1) {
    return NextResponse.json(
      { error: "Connection not found" },
      { status: 404 },
    );
  }

  connections.splice(index, 1);
  saveConnections(connections);

  return NextResponse.json({ success: true });
}