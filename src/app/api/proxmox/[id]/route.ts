import { NextResponse } from "next/server";
import { connection } from "next/server";
import { findConnection, resolveApiKey } from "@/lib/config";
import { cleanCpuModel } from "@/lib/adapters/proxmox";
import type { ProxmoxGuest, ProxmoxStatus } from "@/lib/types";

export interface ProxmoxProxyResponse extends ProxmoxStatus {
  error?: string;
}

interface PveNode {
  node: string;
  status?: string;
}

interface PveStatus {
  cpu?: number;
  // Host memory is nested under memory.{used,total} (bytes) in modern PVE
  // versions; mem/maxmem kept as fallback for older releases.
  memory?: { used?: number; total?: number };
  mem?: number;
  maxmem?: number;
  uptime?: number;
  cpuinfo?: {
    model?: string;
    cores?: number;
    cpus?: number;
    sockets?: number;
  };
}

interface PveGuest {
  vmid?: number;
  name?: string;
  status?: string;
  cpu?: number;
  mem?: number;
  maxmem?: number;
}

// Undici dispatcher for self-signed certs, scoped strictly to Proxmox.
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

/**
 * Read-only GET against the Proxmox REST API. STRICTLY GET — no mutations.
 * Tries the self-signed-tolerant dispatcher first (Proxmox ships a default
 * self-signed cert), then retries with default verification.
 */
async function pveGet<T>(
  baseUrl: string,
  path: string,
  apiKey: string | null,
  timeoutMs = 8000,
): Promise<T> {
  const dispatcher = await getInsecureDispatcher();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const headers: Record<string, string> = { Accept: "application/json" };
    if (apiKey) headers["Authorization"] = `PVEAPIToken=${apiKey}`;
    let res: Response;
    try {
      res = await fetch(`${baseUrl}${path}`, {
        headers,
        signal: controller.signal,
        ...(dispatcher ? { dispatcher } : {}),
      });
    } catch (err) {
      if (!dispatcher) throw err;
      res = await fetch(`${baseUrl}${path}`, { headers, signal: controller.signal });
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { data: T };
    return body.data;
  } finally {
    clearTimeout(timeout);
  }
}

function toGb(bytes: number | undefined): number {
  return Math.round(((bytes ?? 0) / 1024 ** 3) * 10) / 10;
}

/**
 * GET /api/proxmox/[id] — normalized read-only Proxmox VE host snapshot:
 * host status + QEMU VMs + LXC containers for the first online node.
 */
export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<NextResponse<ProxmoxProxyResponse>> {
  await connection();

  const { id } = await params;
  const conn = findConnection(id);
  if (!conn) {
    return NextResponse.json(
      { nodeName: "", cpuPercent: 0, memUsedGb: 0, memTotalGb: 0, memPercent: 0, uptimeSeconds: 0, vms: [], lxcs: [], error: "Connection not found" },
      { status: 404 },
    );
  }
  if (conn.type !== "proxmox") {
    return NextResponse.json(
      { nodeName: "", cpuPercent: 0, memUsedGb: 0, memTotalGb: 0, memPercent: 0, uptimeSeconds: 0, vms: [], lxcs: [], error: `Connection "${conn.name}" is not a Proxmox node` },
      { status: 400 },
    );
  }

  const baseUrl = conn.baseUrl.replace(/\/+$/, "");
  const apiKey = resolveApiKey(conn);

  try {
    // Auto-discover the node: first online node, else the first node
    const nodes = await pveGet<PveNode[]>(baseUrl, "/api2/json/nodes", apiKey);
    const online = nodes.find((n) => n.status === "online") ?? nodes[0];
    if (!online?.node) {
      return NextResponse.json(
        { nodeName: "", cpuPercent: 0, memUsedGb: 0, memTotalGb: 0, memPercent: 0, uptimeSeconds: 0, vms: [], lxcs: [], error: "No Proxmox nodes returned" },
        { status: 502 },
      );
    }

    const node = encodeURIComponent(online.node);
    const [status, qemu, lxc] = await Promise.all([
      pveGet<PveStatus>(baseUrl, `/api2/json/nodes/${node}/status`, apiKey).catch(
        () => ({}) as PveStatus,
      ),
      pveGet<PveGuest[]>(baseUrl, `/api2/json/nodes/${node}/qemu`, apiKey).catch(
        () => [] as PveGuest[],
      ),
      pveGet<PveGuest[]>(baseUrl, `/api2/json/nodes/${node}/lxc`, apiKey).catch(
        () => [] as PveGuest[],
      ),
    ]);

    const memUsed = status.memory?.used ?? status.mem ?? 0;
    const memTotal = status.memory?.total ?? status.maxmem ?? 0;

    const toGuest = (g: PveGuest, type: "vm" | "ct"): ProxmoxGuest => ({
      vmid: g.vmid ?? 0,
      name: g.name ?? String(g.vmid ?? "unknown"),
      status: g.status ?? "unknown",
      cpu: Math.round((g.cpu ?? 0) * 100),
      mem: g.mem ?? 0,
      maxmem: g.maxmem ?? 0,
      type,
    });

    return NextResponse.json({
      nodeName: online.node,
      cpuPercent: Math.round((status.cpu ?? 0) * 100),
      memUsedGb: toGb(memUsed),
      memTotalGb: toGb(memTotal),
      memPercent: memTotal > 0 ? Math.round((memUsed / memTotal) * 100) : 0,
      uptimeSeconds: Math.round(status.uptime ?? 0),
      vms: (qemu ?? []).map((g) => toGuest(g, "vm")),
      lxcs: (lxc ?? []).map((g) => toGuest(g, "ct")),
      cpuModel: cleanCpuModel(status.cpuinfo?.model),
      cpuCores: status.cpuinfo?.cores,
      cpuThreads: status.cpuinfo?.cpus,
      cpuSockets: status.cpuinfo?.sockets,
    });
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === "AbortError"
          ? "Proxmox request timed out (8s)"
          : err.message
        : "Unknown error";
    return NextResponse.json(
      { nodeName: "", cpuPercent: 0, memUsedGb: 0, memTotalGb: 0, memPercent: 0, uptimeSeconds: 0, vms: [], lxcs: [], error: message },
      { status: 502 },
    );
  }
}