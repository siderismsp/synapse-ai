import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { findConnection, resolveApiKey } from "@/lib/config";
import { resolveDataplane } from "../stats/route";

export interface TimeseriesBucket {
  time: string;
  world: number;
  experience: number;
  observation: number;
}

export interface HindsightTimeseriesResponse {
  bankId: string;
  period: string;
  trunc: string;
  timeField: string;
  buckets: TimeseriesBucket[];
  error?: string;
}

const VALID_PERIODS = new Set(["1h", "12h", "1d", "7d", "30d", "90d"]);
const VALID_TIME_FIELDS = new Set(["created_at", "mentioned_at", "occurred_at"]);
const DEFAULT_PERIOD = "7d";
const DEFAULT_TIME_FIELD = "created_at";

/**
 * GET /api/hindsight/[id]/timeseries — memory ingestion timeseries proxy.
 * Forwards period / time_field / bank_id query params to
 * <dataplane>/v1/default/banks/<bank>/stats/memories-timeseries.
 */
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse<HindsightTimeseriesResponse>> {
  await connection();

  const { id } = await params;
  const conn = findConnection(id);
  if (!conn) {
    return NextResponse.json(
      {
        bankId: "",
        period: DEFAULT_PERIOD,
        trunc: "",
        timeField: DEFAULT_TIME_FIELD,
        buckets: [],
        error: "Connection not found",
      },
      { status: 404 },
    );
  }
  if (conn.type !== "hindsight") {
    return NextResponse.json(
      {
        bankId: "",
        period: DEFAULT_PERIOD,
        trunc: "",
        timeField: DEFAULT_TIME_FIELD,
        buckets: [],
        error: `Connection "${conn.name}" is not a Hindsight node`,
      },
      { status: 400 },
    );
  }

  const bankId =
    req.nextUrl.searchParams.get("bank_id") ??
    (typeof conn.meta?.bankId === "string" ? conn.meta.bankId : null) ??
    "hermes";

  const periodParam = req.nextUrl.searchParams.get("period");
  const period =
    periodParam && VALID_PERIODS.has(periodParam) ? periodParam : DEFAULT_PERIOD;

  const timeFieldParam = req.nextUrl.searchParams.get("time_field");
  const timeField =
    timeFieldParam && VALID_TIME_FIELDS.has(timeFieldParam)
      ? timeFieldParam
      : DEFAULT_TIME_FIELD;

  const dataplane = resolveDataplane(conn);
  const apiKey = resolveApiKey(conn);
  const headers: Record<string, string> = { Accept: "application/json" };
  if (apiKey) headers["Authorization"] = `Bearer ${apiKey}`;

  try {
    const url =
      `${dataplane}/v1/default/banks/${encodeURIComponent(bankId)}` +
      `/stats/memories-timeseries?period=${period}&time_field=${timeField}`;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const res = await fetch(url, { headers, signal: controller.signal });
    clearTimeout(timeout);

    if (!res.ok) {
      return NextResponse.json(
        {
          bankId,
          period,
          trunc: "",
          timeField,
          buckets: [],
          error: `Hindsight returned HTTP ${res.status}`,
        },
        { status: 502 },
      );
    }

    const raw = (await res.json()) as {
      bank_id?: string;
      period?: string;
      trunc?: string;
      time_field?: string;
      buckets?: Array<{
        time?: string;
        world?: number;
        experience?: number;
        observation?: number;
      }>;
    };

    const buckets: TimeseriesBucket[] = (raw.buckets ?? []).map((b) => ({
      time: b.time ?? "",
      world: b.world ?? 0,
      experience: b.experience ?? 0,
      observation: b.observation ?? 0,
    }));

    return NextResponse.json({
      bankId: raw.bank_id ?? bankId,
      period: raw.period ?? period,
      trunc: raw.trunc ?? "",
      timeField: raw.time_field ?? timeField,
      buckets,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === "AbortError"
          ? "Hindsight timeseries request timed out (8s)"
          : err.message
        : "Unknown error";
    return NextResponse.json(
      { bankId, period, trunc: "", timeField, buckets: [], error: message },
      { status: 502 },
    );
  }
}