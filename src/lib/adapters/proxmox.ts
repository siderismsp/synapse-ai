import type {
  ProviderAdapter,
  ConnectionConfig,
  ProxmoxGuest,
} from "../types";
import { resolveApiKey } from "../config";

/**
 * Read-only GET against the Proxmox REST API (v2, port 8006).
 * STRICTLY GET — never sends POST/PUT/PATCH/DELETE.
 * Tries the undici self-signed-tolerant dispatcher first (Proxmox ships a
 * default self-signed cert), then falls back to default verification.
 * The insecure dispatcher is scoped strictly to this adapter.
 */
async function pveGet<T>(
  baseUrl: string,
  path: string,
  apiKey: string | null,
  timeoutMs = 6000,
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
      // Retry without the dispatcher (correctly-provisioned cert)
      res = await fetch(`${baseUrl}${path}`, {
        headers,
        signal: controller.signal,
      });
    }
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = (await res.json()) as { data: T };
    return body.data;
  } finally {
    clearTimeout(timeout);
  }
}

// Undici dispatcher for self-signed certificates, used only by this adapter.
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

/**
 * Clean a raw PVE cpuinfo model string for display, e.g.
 * "Intel(R) Xeon(R) CPU E5-2650 v4 @ 2.20GHz" → "Intel Xeon E5-2650 v4 @ 2.20GHz".
 */
export function cleanCpuModel(model: string | undefined): string | undefined {
  if (!model) return undefined;
  const cleaned = model
    .replace(/\((?:R|TM|C)\)/gi, "")
    .replace(/\bCPU\b/gi, "")
    .replace(/\s{2,}/g, " ")
    .trim();
  return cleaned.length > 0 ? cleaned : undefined;
}

interface PveGuest {
  vmid?: number;
  name?: string;
  status?: string;
  cpu?: number;
  mem?: number;
  maxmem?: number;
}

function toGb(bytes: number | undefined): number {
  return Math.round(((bytes ?? 0) / 1024 ** 3) * 10) / 10;
}

/**
 * Proxmox VE host adapter (read-only).
 * Polls /api2/json for node status + QEMU/LXC guest lists.
 */
export const proxmoxAdapter: ProviderAdapter = {
  type: "proxmox",

  async getStatus(config: ConnectionConfig) {
    const startTime = Date.now();
    const baseUrl = config.baseUrl.replace(/\/+$/, "");
    const apiKey = resolveApiKey(config);

    try {
      // Try the self-signed-tolerant dispatcher first (Proxmox default);
      // pveGet falls back to strict verification automatically.
      let nodes: PveNode[];
      try {
        nodes = await pveGet<PveNode[]>(baseUrl, "/api2/json/nodes", apiKey);
      } catch {
        return {
          connectionId: config.id,
          status: "offline" as const,
          latencyMs: Date.now() - startTime,
          timestamp: new Date().toISOString(),
          error: "Cannot reach Proxmox API /api2/json/nodes",
        };
      }

      const online = nodes.find((n) => n.status === "online") ?? nodes[0];
      if (!online?.node) {
        return {
          connectionId: config.id,
          status: "degraded" as const,
          latencyMs: Date.now() - startTime,
          timestamp: new Date().toISOString(),
          error: "No Proxmox nodes returned",
        };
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

      const vms = (qemu ?? []).map((g) => toGuest(g, "vm"));
      const lxcs = (lxc ?? []).map((g) => toGuest(g, "ct"));

      return {
        connectionId: config.id,
        status: "online" as const,
        latencyMs: Date.now() - startTime,
        timestamp: new Date().toISOString(),
        proxmox: {
          nodeName: online.node,
          cpuPercent: Math.round((status.cpu ?? 0) * 100),
          memUsedGb: toGb(memUsed),
          memTotalGb: toGb(memTotal),
          memPercent: memTotal > 0 ? Math.round((memUsed / memTotal) * 100) : 0,
          uptimeSeconds: Math.round(status.uptime ?? 0),
          vms,
          lxcs,
          cpuModel: cleanCpuModel(status.cpuinfo?.model),
          cpuCores: status.cpuinfo?.cores,
          cpuThreads: status.cpuinfo?.cpus,
          cpuSockets: status.cpuinfo?.sockets,
        },
      };
    } catch (err) {
      const message =
        err instanceof Error
          ? err.name === "AbortError"
            ? "Proxmox request timed out (6s)"
            : err.message
          : "Unknown error";
      return {
        connectionId: config.id,
        status: "offline" as const,
        latencyMs: Date.now() - startTime,
        timestamp: new Date().toISOString(),
        error: message,
      };
    }
  },
};