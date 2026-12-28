import { NextResponse } from "next/server";
import { connection } from "next/server";
import { findConnection } from "@/lib/config";
import { checkAllEndpoints } from "@/lib/adapters/services-check";
import type { ServicesStatus } from "@/lib/types";

export interface ServicesProxyResponse extends ServicesStatus {
  error?: string;
}

/**
 * GET /api/services/[id] — read-only parallel health check of every
 * endpoint on a "services" watchlist connection (3s timeout each).
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse<ServicesProxyResponse>> {
  await connection();

  const { id } = await params;
  const conn = findConnection(id);
  if (!conn) {
    return NextResponse.json({ endpoints: [], error: "Connection not found" }, { status: 404 });
  }
  if (conn.type !== "services") {
    return NextResponse.json(
      { endpoints: [], error: `Connection "${conn.name}" is not a services watchlist` },
      { status: 400 },
    );
  }

  const endpoints = conn.endpoints ?? [];
  if (endpoints.length === 0) {
    return NextResponse.json({ endpoints: [] });
  }

  const results = await checkAllEndpoints(endpoints);
  return NextResponse.json({ endpoints: results });
}