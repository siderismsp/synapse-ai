import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";

export interface ProbeField {
  /** Dot-separated JSON path (e.g. "data.uptime_s") */
  path: string;
  type: "number" | "string" | "boolean" | "array";
  sample: unknown;
  suggestedLabel: string;
  /** For array-of-objects: a likely display key within each item */
  displayKey?: string;
}

export interface ProbeResponse {
  ok: boolean;
  latencyMs: number;
  fields?: ProbeField[];
  rawPreview?: string;
  error?: string;
}

/** Human-friendly label from a JSON path segment (uptime_s → "Uptime S") */
function toLabel(segment: string): string {
  return segment
    .replace(/[_-]+/g, " ")
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

function typeOf(value: unknown): ProbeField["type"] {
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  return "string";
}

/** Likely display key for an array of objects (name, id, model, title, status…) */
function detectDisplayKey(items: unknown[]): string | undefined {
  const candidates = ["name", "id", "model", "title", "status", "label", "host", "service"];
  const first = items.find((i) => i && typeof i === "object" && !Array.isArray(i)) as
    | Record<string, unknown>
    | undefined;
  if (!first) return undefined;
  for (const key of candidates) {
    if (key in first && (typeof first[key] === "string" || typeof first[key] === "number")) {
      return key;
    }
  }
  return undefined;
}

/**
 * Recursively flatten JSON up to maxDepth levels into candidate fields.
 *
 * Keys containing literal dots (e.g. Frigate's `cpu_usages["frigate.full_system"]`)
 * are escaped as `key\0.1` so path resolution can unambiguously match the
 * longest literal key at each level; the escaped marker renders back to the
 * raw key in suggested labels.
 */
function flatten(obj: unknown, maxDepth: number): ProbeField[] {
  const fields: ProbeField[] = [];

  const emitLabel = (segment: string): string =>
    toLabel(segment.replace(/\0\./g, "."));

  const walk = (
    value: unknown,
    prefix: string,
    depth: number,
  ) => {
    if (depth > maxDepth) return;
    if (Array.isArray(value)) {
      const type = typeOf(value);
      const sample =
        value.length > 0
          ? typeof value[0] === "object"
            ? `[${value.length} items]`
            : value.slice(0, 3)
          : [];
      fields.push({
        path: prefix,
        type,
        sample,
        suggestedLabel: emitLabel(prefix.split(".").pop() ?? prefix),
        ...(type === "array" && value.length > 0
          ? { displayKey: detectDisplayKey(value) }
          : {}),
      });
      // Also walk the first object item one level deeper so nested keys surface
      const firstObj = value.find((v) => v && typeof v === "object" && !Array.isArray(v));
      if (firstObj && depth < maxDepth) {
        walk(firstObj, `${prefix}[]`, depth + 1);
      }
      return;
    }
    if (value && typeof value === "object") {
      const keys = Object.keys(value as Record<string, unknown>);
      const counts = new Map<string, number>();
      for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1);
      for (const [key, child] of Object.entries(value as Record<string, unknown>)) {
        // Escape dots inside literal keys so resolution stays unambiguous
        const escapedKey = key.replace(/\./g, "\0.");
        const path = prefix ? `${prefix}.${escapedKey}` : escapedKey;
        if (child && typeof child === "object") {
          walk(child, path, depth + 1);
        } else {
          // When this key also appears as an object key at the same level
          // (likely repeating across the response), prefix the parent segment
          // so the label is unambiguous (e.g. "Recordings Free" vs "Free")
          const parentSegment =
            prefix.split(".").pop()?.replace(/\0\./g, ".") ?? "";
          const ambiguous =
            (counts.get(key) ?? 0) > 1 && parentSegment.length > 0;
          const label = ambiguous
            ? `${emitLabel(parentSegment)} ${emitLabel(key)}`
            : emitLabel(key);
          fields.push({
            path,
            type: typeOf(child),
            sample: child,
            suggestedLabel: label,
          });
        }
      }
      return;
    }
    // Primitive at the root
    if (prefix) {
      fields.push({
        path: prefix,
        type: typeOf(value),
        sample: value,
        suggestedLabel: emitLabel(prefix.split(".").pop() ?? prefix),
      });
    }
  };

  walk(obj, "", 0);
  return fields;
}

/** Fetch with a timeout, retrying once with the undici insecure dispatcher
 *  (self-signed LAN certs are common in a local control plane). */
async function fetchJson(
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<Response> {
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      res:       return await fetch(url, { headers, signal: controller.signal });
    } finally {
      clearTimeout(timeout);
    }
  } catch (err) {
    // Retry with the undici insecure dispatcher (self-signed certs)
    const { Agent } = await import("undici");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      return await fetch(url, {
        headers,
        signal: controller.signal,
        // @ts-expect-error undici option not in the DOM fetch types
        dispatcher: new Agent({ connect: { rejectUnauthorized: false } }),
      });
    } finally {
      clearTimeout(timeout);
    }
  }
}

/**
 * POST /api/probe — probe an arbitrary JSON endpoint and return flattened
 * candidate fields for the custom-json connection metric picker.
 * Server-side fetch (LAN-friendly); 5s timeout.
 */
export async function POST(
  req: NextRequest,
): Promise<NextResponse<ProbeResponse>> {
  // Request-bound (Cache Components equivalent of force-dynamic)
  await connection();

  try {
    const body = (await req.json()) as {
      url?: string;
      apiKey?: string;
      headerName?: string;
    };

    const url = body.url?.trim();
    if (!url) {
      return NextResponse.json({ ok: false, latencyMs: 0, error: "Missing url" });
    }
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return NextResponse.json({ ok: false, latencyMs: 0, error: "Invalid URL" });
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return NextResponse.json({
        ok: false,
        latencyMs: 0,
        error: "Only http/https URLs are supported",
      });
    }

    const headers: Record<string, string> = { Accept: "application/json" };
    if (body.apiKey) {
      const headerName = body.headerName?.trim() || "Authorization";
      headers[headerName] =
        headerName.toLowerCase() === "authorization" &&
        !/^(Bearer|Basic)\s/i.test(body.apiKey)
          ? `Bearer ${body.apiKey}`
          : body.apiKey;
    }

    const startTime = performance.now();
    let res: Response;
    try {
      res = await fetchJson(url, headers, 5000);
    } catch {
      const latencyMs = Math.round(performance.now() - startTime);
      return NextResponse.json({
        ok: false,
        latencyMs,
        error: "Endpoint unreachable (timeout or connection error)",
      });
    }
    const latencyMs = Math.round(performance.now() - startTime);

    if (!res.ok) {
      return NextResponse.json({
        ok: false,
        latencyMs,
        error: `HTTP ${res.status}: ${res.statusText}`,
      });
    }

    let data: unknown;
    try {
      data = await res.json();
    } catch {
      const contentType = res.headers.get("content-type") ?? "unknown";
      return NextResponse.json({
        ok: false,
        latencyMs,
        error: `Response is not valid JSON (content-type: ${contentType})`,
      });
    }

    const fields = flatten(data, 3);
    if (fields.length === 0) {
      return NextResponse.json({
        ok: false,
        latencyMs,
        error: "Parsed JSON contained no extractable fields",
      });
    }

    const rawPreview = JSON.stringify(data, null, 2).slice(0, 4000);

    return NextResponse.json({ ok: true, latencyMs, fields, rawPreview });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({ ok: false, latencyMs: 0, error: message });
  }
}