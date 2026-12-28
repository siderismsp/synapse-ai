import { NextResponse } from "next/server";
import { seedExampleConnections, loadConnections, maskConnection } from "@/lib/config";

/**
 * POST /api/connections/seed — explicitly copy the example connections
 * into the stack. Only applies when the stack is empty (never overwrites).
 */
export async function POST(): Promise<
  NextResponse<{
    seeded: boolean;
    connections: ReturnType<typeof maskConnection>[];
    error?: string;
  }>
> {
  try {
    const result = seedExampleConnections();
    const connections = loadConnections().map(maskConnection);
    return NextResponse.json({ seeded: result.seeded, connections });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json(
      { seeded: false, connections: [], error: message },
      { status: 500 },
    );
  }
}