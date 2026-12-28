import { NextResponse } from "next/server";
import { connection } from "next/server";
import { findConnection, resolveApiKey } from "@/lib/config";
import { resolveDataplane } from "../stats/route";

export interface HindsightBanksResponse {
  banks: string[];
  error?: string;
}

/**
 * GET /api/hindsight/[id]/banks — list memory banks (read-only proxy to
 * the Hindsight dataplane). Used by the compact bank switcher on cards.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse<HindsightBanksResponse>> {
  await connection();

  const { id } = await params;
  const conn = findConnection(id);
  if (!conn) {
    return NextResponse.json({ banks: [], error: "Connection not found" }, { status: 404 });
  }
  if (conn.type !== "hindsight") {
    return NextResponse.json(
      { banks: [], error: `Connection "${conn.name}" is not a Hindsight node` },
      { status: 400 },
    );
  }

  const dataplane = resolveDataplane(conn);
  const apiKey = resolveApiKey(conn);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(`${dataplane}/v1/default/banks`, {
      headers,
      signal: controller.signal,
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return NextResponse.json(
        { banks: [], error: `Hindsight returned HTTP ${res.status}` },
        { status: 502 },
      );
    }

    const raw = (await res.json()) as { banks?: Array<{ bank_id?: string }> };
    const banks = (raw.banks ?? [])
      .map((b) => b.bank_id)
      .filter((b): b is string => typeof b === "string");

    return NextResponse.json({ banks });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === "AbortError"
          ? "Hindsight banks request timed out (8s)"
          : err.message
        : "Unknown error";
    return NextResponse.json({ banks: [], error: message }, { status: 502 });
  }
}