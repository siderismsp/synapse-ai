import type { ServiceEndpoint, ServiceEndpointResult } from "../types";

/** Shared undici dispatcher for self-signed certs, scoped to services checks */
let insecureDispatcher: unknown = null;
let dispatcherLoaded = false;
async function getInsecureDispatcher(): Promise<unknown> {
  if (dispatcherLoaded) return insecureDispatcher;
  dispatcherLoaded = true;
  try {
    const { Agent } = await import("undici");
    insecureDispatcher = new Agent({
      connect: { rejectUnauthorized: false },
    });
  } catch {
    insecureDispatcher = null;
  }
  return insecureDispatcher;
}

export function endpointUrl(ep: ServiceEndpoint): string {
  const path = ep.path && ep.path.startsWith("/") ? ep.path : `/${ep.path ?? ""}`;
  return `${ep.protocol}://${ep.host}:${ep.port}${path || "/"}`;
}

/**
 * STRICTLY read-only GET health check for one endpoint.
 * green:  HTTP 200–399 and latency <= slowThresholdMs
 * yellow: reachable but latency > threshold OR HTTP 401/403
 * red:    timeout, connection refused, or HTTP 5xx
 */
export async function checkEndpoint(
  ep: ServiceEndpoint,
  timeoutMs = 3000,
): Promise<ServiceEndpointResult> {
  const threshold = ep.slowThresholdMs ?? 500;
  const started = performance.now();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  const checkedAt = new Date().toISOString();
  try {
    const dispatcher = await getInsecureDispatcher();
    let res: Response;
    try {
      res = await fetch(endpointUrl(ep), {
        method: "GET",
        headers: { Accept: "*/*" },
        signal: controller.signal,
        redirect: "follow",
        cache: "no-store",
        ...(dispatcher ? { dispatcher } : {}),
      });
    } catch (err) {
      if (!dispatcher) throw err;
      // Retry with strict verification if the insecure dispatcher failed
      res = await fetch(endpointUrl(ep), {
        method: "GET",
        headers: { Accept: "*/*" },
        signal: controller.signal,
        redirect: "follow",
        cache: "no-store",
      });
    }
    const latencyMs = Math.round(performance.now() - started);
    let status: ServiceEndpointResult["status"];
    if (res.status >= 500) {
      status = "red";
    } else if (res.status === 401 || res.status === 403) {
      status = "yellow";
    } else {
      // 200–399 green when fast; anything else (other 4xx) is a response
      // but not a clean healthy 2xx, so treat as yellow
      status =
        res.status >= 200 && res.status < 400 && latencyMs <= threshold
          ? "green"
          : "yellow";
    }
    return { id: ep.id, name: ep.name, status, latencyMs, statusCode: res.status, checkedAt };
  } catch {
    return { id: ep.id, name: ep.name, status: "red", latencyMs: null, statusCode: null, checkedAt };
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Check every endpoint in parallel. Never throws; unreachable
 * endpoints come back as red.
 */
export async function checkAllEndpoints(
  endpoints: ServiceEndpoint[],
  timeoutMs = 3000,
): Promise<ServiceEndpointResult[]> {
  const settled = await Promise.allSettled(
    endpoints.map((ep) => checkEndpoint(ep, timeoutMs)),
  );
  return settled.map((r, i) =>
    r.status === "fulfilled"
      ? r.value
      : {
          id: endpoints[i].id,
          name: endpoints[i].name,
          status: "red" as const,
          latencyMs: null,
          statusCode: null,
          checkedAt: new Date().toISOString(),
        },
  );
}