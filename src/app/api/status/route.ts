import { NextResponse } from "next/server";
import { connection } from "next/server";
import { loadConnections } from "@/lib/config";
import { getAdapter } from "@/lib/adapters/registry";
import type { StatusResponse, ProviderStatusResult } from "@/lib/types";

const POLL_TIMEOUT_MS = 3000;

async function pollNode(
  connectionId: string,
  statusPromise: Promise<ProviderStatusResult>,
): Promise<ProviderStatusResult> {
  const timeoutPromise = new Promise<ProviderStatusResult>((resolve) =>
    setTimeout(
      () =>
        resolve({
          connectionId,
          status: "offline",
          latencyMs: POLL_TIMEOUT_MS,
          timestamp: new Date().toISOString(),
          error: "Poll timed out (3s)",
        }),
      POLL_TIMEOUT_MS,
    ),
  );

  return Promise.race([statusPromise, timeoutPromise]);
}

export async function GET(): Promise<NextResponse<StatusResponse>> {
  // Mark this handler as request-bound so it is never prerendered or
  // cached at build time (the Cache Components equivalent of force-dynamic).
  await connection();

  const connections = loadConnections();
  const enabledConnections = connections.filter((c) => c.enabled);

  // Poll all enabled connections in parallel with individual timeouts
  const polls = enabledConnections.map((conn) => {
    const adapter = getAdapter(conn.type);
    return pollNode(conn.id, adapter.getStatus(conn));
  });

  const results = await Promise.allSettled(polls);

  const nodes: ProviderStatusResult[] = results.map((result, index) => {
    if (result.status === "fulfilled") {
      return result.value;
    }
    // Should not happen due to timeout race, but handle gracefully
    return {
      connectionId: enabledConnections[index].id,
      status: "offline" as const,
      latencyMs: POLL_TIMEOUT_MS,
      timestamp: new Date().toISOString(),
      error: "Adapter threw an error",
    };
  });

  // Build summary
  const onlineNodes = nodes.filter((n) => n.status === "online").length;
  const degradedNodes = nodes.filter((n) => n.status === "degraded").length;
  const offlineNodes = nodes.filter((n) => n.status === "offline").length;

  let totalLoadedModels = 0;
  let totalVramBytes = 0;
  let cloudBalance: number | undefined;

  for (const node of nodes) {
    if (node.loadedModels) {
      totalLoadedModels += node.loadedModels.length;
      for (const model of node.loadedModels) {
        if (model.sizeVram) {
          totalVramBytes += model.sizeVram;
        }
      }
    }
    if (node.credits?.balance != null) {
      cloudBalance = (cloudBalance ?? 0) + node.credits.balance;
    }
  }

  return NextResponse.json({
    nodes,
    summary: {
      totalNodes: nodes.length,
      onlineNodes,
      degradedNodes,
      offlineNodes,
      totalLoadedModels,
      totalVramBytes,
      cloudBalance,
    },
  });
}