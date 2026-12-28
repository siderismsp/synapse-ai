"use client";

import { useState, useEffect, useRef } from "react";
import { useDashboard } from "./DashboardProvider";
import { Sparkline } from "./Sparkline";
import type {
  ProviderStatusResult,
  GpuInfo,
  ProxmoxStatus,
  MaskedConnection,
  ServiceEndpoint,
  ServiceProtocol,
} from "@/lib/types";
import {
  X,
  Play,
  Loader2,
  CheckCircle2,
  XCircle,
  ExternalLink,
  Pencil,
  Trash2,
} from "lucide-react";
import { Playground } from "./Playground";
import { MemoryConstellation } from "./MemoryConstellation";
import { HindsightActivity } from "./HindsightActivity";
import { HindsightStatsPanel } from "./HindsightStatsPanel";

interface DetailsDrawerProps {
  connectionId: string | null;
  onClose: () => void;
  onEdit?: (connectionId: string) => void;
  /** Initial tab to open when the drawer mounts (e.g. "playground" from a card button) */
  initialTab?: "overview" | "playground" | "constellation" | "activity";
}

export function DetailsDrawer({
  connectionId,
  onClose,
  onEdit,
  initialTab,
}: DetailsDrawerProps) {
  const { connections, status, latencyHistory, testInference } = useDashboard();
  const [testing, setTesting] = useState(false);
  const [activeTab, setActiveTab] = useState<
    "overview" | "playground" | "constellation" | "activity"
  >(initialTab ?? "overview");
  const [testResult, setTestResult] = useState<{
    success: boolean;
    ttftMs?: number;
    tokensPerSec?: number;
    totalTokens?: number;
    responseText?: string;
    error?: string;
  } | null>(null);

  const connection = connections.find((c) => c.id === connectionId);
  const nodeStatus: ProviderStatusResult | undefined = status?.nodes.find(
    (n) => n.connectionId === connectionId,
  );
  const latency = latencyHistory[connectionId ?? ""] ?? [];
  const supportsPlayground = ["openai-compat", "ollama", "openrouter"].includes(
    connection?.type ?? "",
  );
  const isHindsight = connection?.type === "hindsight";
  const isServices = connection?.type === "services";

  useEffect(() => {
    setTestResult(null);
    setTesting(false);
    setActiveTab("overview");
  }, [connectionId]);

  // Track pointer-down origin so text-selection drags that end on the
  // backdrop don't close the drawer and lose context.
  const backdropPressRef = useRef<EventTarget | null>(null);

  if (!connection) return null;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const result = await testInference(connection.id);
      setTestResult(result);
    } catch (err) {
      setTestResult({ success: false, error: String(err) });
    } finally {
      setTesting(false);
    }
  };

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 bg-black/40 z-40 modal-backdrop"
        onMouseDown={(e) => {
          backdropPressRef.current = e.target;
        }}
        onClick={(e) => {
          if (backdropPressRef.current === e.target) onClose();
          backdropPressRef.current = null;
        }}
      />

      {/* Drawer */}
      <div className="fixed top-0 right-0 h-full w-full max-w-lg bg-[#11141D] border-l border-white/[0.08] z-50 drawer-enter flex flex-col custom-scroll overflow-y-auto">
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-center justify-between px-5 py-4 bg-[#11141D] border-b border-white/[0.06]">
          <div className="min-w-0">
            <h2 className="text-sm font-semibold text-gray-200 truncate">{connection.name}</h2>
            <p className="text-[11px] text-gray-500 telemetry truncate">{connection.baseUrl}</p>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {connection.webUiUrl && (
              <a
                href={connection.webUiUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-1.5 rounded-md hover:bg-white/[0.06] text-gray-400 transition-colors"
                title="Open Web UI"
              >
                <ExternalLink size={15} />
              </a>
            )}
            {onEdit && (
              <button
                onClick={() => onEdit(connection.id)}
                className="p-1.5 rounded-md hover:bg-white/[0.06] text-gray-400 transition-colors"
                title="Edit Connection"
              >
                <Pencil size={15} />
              </button>
            )}
            <button
              onClick={onClose}
              className="p-1.5 rounded-md hover:bg-white/[0.06] text-gray-400 transition-colors"
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Tab switcher (Playground for inference providers, Constellation for Hindsight) */}
        {(supportsPlayground || isHindsight) && (
          <div className="flex items-center gap-1 px-5 pt-3">
            <button
              onClick={() => setActiveTab("overview")}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                activeTab === "overview"
                  ? "bg-white/[0.06] text-gray-200"
                  : "text-gray-500 hover:text-gray-300 hover:bg-white/[0.03]"
              }`}
            >
              Overview
            </button>
            {supportsPlayground && (
              <button
                onClick={() => setActiveTab("playground")}
                className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                  activeTab === "playground"
                    ? "bg-white/[0.06] text-gray-200"
                    : "text-gray-500 hover:text-gray-300 hover:bg-white/[0.03]"
                }`}
              >
                Playground
              </button>
            )}
            {isHindsight && (
              <>
                <button
                  onClick={() => setActiveTab("activity")}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    activeTab === "activity"
                      ? "bg-white/[0.06] text-gray-200"
                      : "text-gray-500 hover:text-gray-300 hover:bg-white/[0.03]"
                  }`}
                >
                  Activity
                </button>
                <button
                  onClick={() => setActiveTab("constellation")}
                  className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                    activeTab === "constellation"
                      ? "bg-white/[0.06] text-gray-200"
                      : "text-gray-500 hover:text-gray-300 hover:bg-white/[0.03]"
                  }`}
                >
                  Constellation
                </button>
              </>
            )}
          </div>
        )}

        {activeTab === "activity" && isHindsight ? (
          <div className="p-5">
            <HindsightActivity connectionId={connection.id} />
          </div>
        ) : activeTab === "constellation" && isHindsight ? (
          <div className="p-5">
            <MemoryConstellation connectionId={connection.id} mode="interactive" height={380} />
          </div>
        ) : activeTab === "playground" && supportsPlayground ? (
          <div className="p-5">
            <Playground connection={connection} nodeStatus={nodeStatus} />
          </div>
        ) : (
        <div className="flex flex-col gap-5 p-5">
          {/* Hindsight bank stats (KPIs + composition + link types) */}
          {isHindsight && (
            <HindsightStatsPanel connectionId={connection.id} />
          )}

          {/* Services watchlist: endpoint table + manage form */}
          {isServices && connection && (
            <ServicesManager connection={connection} nodeStatus={nodeStatus} />
          )}

          {/* Proxmox host + guest table */}
          {nodeStatus?.proxmox && (
            <ProxmoxDetailPanel status={nodeStatus.proxmox} connection={connection} />
          )}

          {/* Status */}
          <div className="flex items-center gap-3">
            <div
              className={`w-2.5 h-2.5 rounded-full ${
                nodeStatus?.status === "online"
                  ? "bg-emerald"
                  : nodeStatus?.status === "degraded"
                    ? "bg-amber"
                    : "bg-rose"
              }`}
            />
            <span className="text-sm text-gray-300 capitalize">
              {nodeStatus?.status ?? "unknown"}
            </span>
            {nodeStatus?.latencyMs != null && (
              <span className="telemetry text-xs text-gray-500">
                {Math.round(nodeStatus.latencyMs)}ms
              </span>
            )}
          </div>

          {/* Latency history chart */}
          <div className="surface-panel-elevated p-4">
            <h3 className="text-xs font-medium text-gray-400 mb-3 uppercase tracking-wider">
              Latency History
            </h3>
            <Sparkline
              data={latency}
              height={80}
              color="#22D3EE"
            />
            <div className="flex items-center justify-between mt-2 text-[10px] text-gray-600 telemetry">
              <span>{latency.length} samples</span>
              {latency.length > 0 && (
                <span>
                  avg:{" "}
                  {Math.round(
                    latency.reduce((a, b) => a + b, 0) / latency.length,
                  )}
                  ms
                </span>
              )}
            </div>
          </div>

          {/* GPU Telemetry (nvtop-style) */}
          {nodeStatus?.gpus && nodeStatus.gpus.length > 0 && (
            <div className="surface-panel-elevated p-4">
              <h3 className="text-xs font-medium text-gray-400 mb-3 uppercase tracking-wider">
                GPU Telemetry
              </h3>
              <div className="flex flex-col gap-4">
                {nodeStatus.gpus.map((gpu) => (
                  <GpuDetailCard key={gpu.index} gpu={gpu} />
                ))}
              </div>
            </div>
          )}

          {/* Provider-specific telemetry (non-GPU) */}
          {nodeStatus && !nodeStatus.gpus && (
            <div className="surface-panel-elevated p-4">
              <h3 className="text-xs font-medium text-gray-400 mb-3 uppercase tracking-wider">
                Telemetry
              </h3>
              <ProviderTelemetry nodeStatus={nodeStatus} />
            </div>
          )}

          {/* Test Inference */}
          {(connection.type === "openai-compat" || connection.type === "ollama") && (
            <div className="surface-panel-elevated p-4">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-xs font-medium text-gray-400 uppercase tracking-wider">
                  Test Inference
                </h3>
                <button
                  onClick={handleTest}
                  disabled={testing}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium bg-cyan/10 text-cyan hover:bg-cyan/20 disabled:opacity-50 transition-colors"
                >
                  {testing ? (
                    <Loader2 size={12} className="animate-spin" />
                  ) : (
                    <Play size={12} />
                  )}
                  {testing ? "Testing…" : "Run Test"}
                </button>
              </div>

              {testResult && (
                <div className="flex flex-col gap-2">
                  {testResult.success ? (
                    <>
                      <div className="flex items-center gap-2 text-emerald text-xs">
                        <CheckCircle2 size={14} />
                        <span>Inference successful</span>
                      </div>
                      <div className="grid grid-cols-3 gap-3 text-[11px]">
                        {testResult.ttftMs != null && (
                          <div>
                            <span className="text-gray-500 block">TTFT</span>
                            <span className="telemetry text-gray-200">
                              {testResult.ttftMs}ms
                            </span>
                          </div>
                        )}
                        {testResult.tokensPerSec != null && (
                          <div>
                            <span className="text-gray-500 block">Tokens/sec</span>
                            <span className="telemetry text-gray-200">
                              {testResult.tokensPerSec}
                            </span>
                          </div>
                        )}
                        {testResult.totalTokens != null && (
                          <div>
                            <span className="text-gray-500 block">Tokens</span>
                            <span className="telemetry text-gray-200">
                              {testResult.totalTokens}
                            </span>
                          </div>
                        )}
                      </div>
                      {testResult.responseText && (
                        <div className="mt-1 p-2 rounded bg-white/[0.03] border border-white/[0.04]">
                          <p className="text-xs text-gray-400 leading-relaxed">
                            {testResult.responseText}
                          </p>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="flex items-center gap-2 text-rose text-xs">
                      <XCircle size={14} />
                      <span>{testResult.error ?? "Test failed"}</span>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Raw payload */}
          {nodeStatus?.rawPayload != null && (
            <div className="surface-panel-elevated p-4">
              <h3 className="text-xs font-medium text-gray-400 mb-3 uppercase tracking-wider">
                Raw Payload
              </h3>
              <pre className="text-[10px] telemetry text-gray-500 overflow-x-auto custom-scroll max-h-48 bg-black/20 rounded p-2">
                {JSON.stringify(nodeStatus.rawPayload, null, 2)}
              </pre>
            </div>
          )}

          {/* Error diagnostics */}
          {nodeStatus?.error && (
            <div className="surface-panel-elevated p-4 border-rose/20">
              <h3 className="text-xs font-medium text-rose/80 mb-2 uppercase tracking-wider">
                Error
              </h3>
              <p className="text-xs text-rose/60 telemetry">{nodeStatus.error}</p>
            </div>
          )}
        </div>
        )}
      </div>
    </>
  );
}

/** Full Proxmox host summary + VM/LXC table for the Inspect drawer */
const SERVICE_DOT: Record<string, string> = {
  green: "bg-emerald",
  yellow: "bg-amber",
  red: "bg-rose",
};

/** Empty endpoint form draft */
interface EndpointDraft {
  id: string;
  name: string;
  protocol: ServiceProtocol;
  host: string;
  port: string;
  path: string;
  slowThresholdMs: string;
}

function emptyDraft(): EndpointDraft {
  return {
    id: `ep-${Date.now().toString(36)}`,
    name: "",
    protocol: "http",
    host: "",
    port: "",
    path: "/",
    slowThresholdMs: "500",
  };
}

/** Services watchlist manager: live status table + add/edit/delete form */
function ServicesManager({
  connection,
  nodeStatus,
}: {
  connection: MaskedConnection;
  nodeStatus?: ProviderStatusResult;
}) {
  const { updateConnection, refresh, logActivity } = useDashboard();
  const endpoints = connection.endpoints ?? [];
  const results = nodeStatus?.services?.endpoints ?? [];
  const [draft, setDraft] = useState<EndpointDraft | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const save = async (next: ServiceEndpoint[]) => {
    setSaving(true);
    try {
      await updateConnection(connection.id, { endpoints: next });
      await refresh();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  const commitDraft = async () => {
    if (!draft) return;
    const port = parseInt(draft.port, 10);
    if (!draft.name.trim() || !draft.host.trim() || Number.isNaN(port)) {
      setFormError("Name, host, and a numeric port are required");
      return;
    }
    setFormError(null);
    const isHttp = draft.protocol === "http" || draft.protocol === "https";
    const ep: ServiceEndpoint = {
      id: draft.id,
      name: draft.name.trim(),
      protocol: draft.protocol,
      host: draft.host.trim(),
      port,
      ...(isHttp && draft.path.trim() && { path: draft.path.trim() }),
      ...(draft.slowThresholdMs.trim() && {
        slowThresholdMs: parseInt(draft.slowThresholdMs, 10) || 500,
      }),
    };
    const exists = endpoints.some((e) => e.id === ep.id);
    const next = exists
      ? endpoints.map((e) => (e.id === ep.id ? ep : e))
      : [...endpoints, ep];
    await save(next);
    setDraft(null);
    logActivity({
      category: "system",
      connectionId: connection.id,
      nodeLabel: connection.name,
      message: `${exists ? "Updated" : "Added"} service endpoint ${ep.name}`,
    });
  };

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium text-gray-400 uppercase tracking-wider">
          Watched Endpoints
        </h3>
        <button
          onClick={() => {
            setDraft(emptyDraft());
            setFormError(null);
          }}
          className="px-2.5 py-1 rounded-md text-xs font-medium bg-cyan/10 text-cyan/90 hover:bg-cyan/20 transition-colors"
        >
          + Add Endpoint
        </button>
      </div>

      {/* Endpoint table */}
      <div className="rounded-lg border border-white/[0.06] overflow-hidden">
        <table className="w-full text-[11px]">
          <thead>
            <tr className="bg-white/[0.03] text-gray-500">
              <th className="text-left font-medium px-3 py-1.5">Service</th>
              <th className="text-left font-medium px-3 py-1.5">URL</th>
              <th className="text-left font-medium px-3 py-1.5">Status</th>
              <th className="text-right font-medium px-3 py-1.5">Latency</th>
              <th className="text-right font-medium px-3 py-1.5">HTTP</th>
              <th className="px-3" />
            </tr>
          </thead>
          <tbody>
            {endpoints.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-3 text-center text-gray-600">
                  No endpoints yet — add one to start watching.
                </td>
              </tr>
            )}
            {endpoints.map((ep) => {
              const r = results.find((x) => x.id === ep.id);
              const status = r?.status ?? "red";
              return (
                <tr key={ep.id} className="border-t border-white/[0.04]">
                  <td className="px-3 py-1.5 text-gray-200">{ep.name}</td>
                  <td className="px-3 py-1.5">
                    {(ep.protocol === "http" || ep.protocol === "https") ? (
                      <a
                        href={`${ep.protocol}://${ep.host}:${ep.port}${ep.path ?? "/"}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="telemetry text-gray-400 hover:text-cyan transition-colors truncate block max-w-[220px]"
                      >
                        {ep.protocol}://{ep.host}:{ep.port}
                        {ep.path ?? "/"}
                      </a>
                    ) : (
                      <span className="telemetry text-gray-400 truncate block max-w-[220px]">
                        {ep.protocol}://{ep.host}:{ep.port}
                      </span>
                    )}
                  </td>
                  <td className="px-3 py-1.5">
                    <span
                      className={`inline-flex items-center gap-1 capitalize ${
                        status === "green"
                          ? "text-emerald"
                          : status === "yellow"
                            ? "text-amber"
                            : "text-rose"
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${SERVICE_DOT[status]}`}
                      />
                      {status === "red" ? "down" : status}
                    </span>
                  </td>
                  <td className="px-3 py-1.5 text-right telemetry text-gray-300">
                    {r?.latencyMs != null ? `${r.latencyMs}ms` : "—"}
                  </td>
                  <td className="px-3 py-1.5 text-right telemetry text-gray-500">
                    {r?.statusCode ?? "—"}
                  </td>
                  <td className="px-3 py-1.5 text-right whitespace-nowrap">
                    <button
                      onClick={() => {
                        setDraft({
                          id: ep.id,
                          name: ep.name,
                          protocol: ep.protocol,
                          host: ep.host,
                          port: String(ep.port),
                          path: ep.path ?? "/",
                          slowThresholdMs: String(ep.slowThresholdMs ?? 500),
                        });
                        setFormError(null);
                      }}
                      className="p-1 rounded text-gray-600 hover:text-gray-300 hover:bg-white/[0.06] transition-colors"
                      title="Edit endpoint"
                    >
                      <Pencil size={11} />
                    </button>
                    <button
                      onClick={async () => {
                        await save(endpoints.filter((e) => e.id !== ep.id));
                        logActivity({
                          category: "system",
                          connectionId: connection.id,
                          nodeLabel: connection.name,
                          message: `Removed service endpoint ${ep.name}`,
                        });
                      }}
                      className="p-1 rounded text-gray-600 hover:text-rose hover:bg-rose/10 transition-colors"
                      title="Delete endpoint"
                    >
                      <Trash2 size={11} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Add / edit form */}
      {draft && (
        <div className="surface-panel-elevated p-3 flex flex-col gap-2">
          <span className="text-[10px] uppercase tracking-wider text-gray-500">
            {endpoints.some((e) => e.id === draft.id) ? "Edit Endpoint" : "New Endpoint"}
          </span>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              placeholder="Service name"
              className="px-2.5 py-1.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-xs text-gray-200 placeholder:text-gray-600 focus:outline-none focus:border-cyan/40"
            />
            <div className="flex gap-2">
              <select
                value={draft.protocol}
                onChange={(e) =>
                  setDraft({ ...draft, protocol: e.target.value as ServiceProtocol })
                }
                className="px-2 py-1.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-xs text-gray-200 focus:outline-none focus:border-cyan/40"
              >
                <option value="http">http</option>
                <option value="https">https</option>
                <option value="tcp">tcp</option>
                <option value="udp">udp</option>
              </select>
              <input
                value={draft.host}
                onChange={(e) => setDraft({ ...draft, host: e.target.value })}
                placeholder="Host / IP"
                className="flex-1 min-w-0 px-2.5 py-1.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-xs telemetry text-gray-200 placeholder:text-gray-600 focus:outline-none focus:border-cyan/40"
              />
              <input
                value={draft.port}
                onChange={(e) => setDraft({ ...draft, port: e.target.value })}
                placeholder="Port"
                inputMode="numeric"
                className="w-16 px-2.5 py-1.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-xs telemetry text-gray-200 placeholder:text-gray-600 focus:outline-none focus:border-cyan/40"
              />
            </div>
            <input
              value={draft.path}
              onChange={(e) => setDraft({ ...draft, path: e.target.value })}
              placeholder="Health path (e.g. /health)"
              className="px-2.5 py-1.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-xs telemetry text-gray-200 placeholder:text-gray-600 focus:outline-none focus:border-cyan/40"
              disabled={draft.protocol === "tcp" || draft.protocol === "udp"}
            />
            <input
              value={draft.slowThresholdMs}
              onChange={(e) => setDraft({ ...draft, slowThresholdMs: e.target.value })}
              placeholder="Slow threshold (ms)"
              inputMode="numeric"
              className="px-2.5 py-1.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-xs telemetry text-gray-200 placeholder:text-gray-600 focus:outline-none focus:border-cyan/40"
            />
          </div>
          {formError && <span className="text-[10px] text-rose">{formError}</span>}
          <div className="flex items-center gap-2">
            <button
              onClick={commitDraft}
              disabled={saving}
              className="px-3 py-1.5 rounded-md text-xs font-medium bg-cyan/10 text-cyan/90 hover:bg-cyan/20 transition-colors disabled:opacity-40"
            >
              {saving ? "Saving…" : "Save Endpoint"}
            </button>
            <button
              onClick={() => setDraft(null)}
              className="px-3 py-1.5 rounded-md text-xs text-gray-500 hover:text-gray-300 hover:bg-white/[0.06] transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function ProxmoxDetailPanel({
  status,
  connection,
}: {
  status: ProxmoxStatus;
  connection?: MaskedConnection;
}) {
  const guests = [...status.vms, ...status.lxcs].sort(
    (a, b) => a.vmid - b.vmid,
  );
  const running = guests.filter((g) => g.status === "running").length;
  const uptimeDays = Math.floor(status.uptimeSeconds / 86400);
  const uptimeHours = Math.floor((status.uptimeSeconds % 86400) / 3600);

  // Host hardware summary, e.g. "2 sockets · 14 cores · 28 threads"
  const cpuSummary =
    status.cpuSockets != null && status.cpuCores != null && status.cpuThreads != null
      ? `${status.cpuSockets} socket${status.cpuSockets === 1 ? "" : "s"} · ${status.cpuCores} cores · ${status.cpuThreads} threads`
      : status.cpuCores != null && status.cpuThreads != null
        ? `${status.cpuCores} cores · ${status.cpuThreads} threads`
        : null;

  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-medium text-gray-400 uppercase tracking-wider">
          Proxmox Host · {status.nodeName}
        </h3>
        <span className="telemetry text-[10px] text-gray-600">
          up {uptimeDays}d {uptimeHours}h
        </span>
      </div>

      {/* Host hardware summary */}
      {(status.cpuModel || cpuSummary || connection?.memoryType) && (
        <div className="surface-panel-elevated px-3 py-2 flex flex-col gap-0.5">
          {status.cpuModel && (
            <span className="text-xs text-gray-200 truncate" title={status.cpuModel}>
              {status.cpuModel}
            </span>
          )}
          <div className="flex items-center gap-2 text-[10px] text-gray-500">
            {cpuSummary && <span className="telemetry">{cpuSummary}</span>}
            {connection?.memoryType && (
              <span className="px-1.5 py-px rounded border border-amber/20 bg-amber/5 text-amber/80">
                {connection.memoryType}
              </span>
            )}
          </div>
        </div>
      )}

      {/* Host KPIs */}
      <div className="grid grid-cols-3 gap-2">
        <div className="surface-panel-elevated px-3 py-2 flex flex-col gap-0.5">
          <span className="text-[9px] uppercase tracking-wider text-gray-600">CPU</span>
          <span className="telemetry text-sm text-cyan">{status.cpuPercent}%</span>
        </div>
        <div className="surface-panel-elevated px-3 py-2 flex flex-col gap-0.5">
          <span className="text-[9px] uppercase tracking-wider text-gray-600">Memory</span>
          <span className="telemetry text-sm text-gray-200">
            {status.memPercent}%
            <span className="text-[10px] text-gray-500 ml-1">
              {status.memUsedGb}/{status.memTotalGb}G
            </span>
          </span>
        </div>
        <div className="surface-panel-elevated px-3 py-2 flex flex-col gap-0.5">
          <span className="text-[9px] uppercase tracking-wider text-gray-600">Guests</span>
          <span className="telemetry text-sm text-emerald">
            {running}
            <span className="text-[10px] text-gray-500">/{guests.length} running</span>
          </span>
        </div>
      </div>

      {/* Guest table */}
      <div className="rounded-lg border border-white/[0.06] overflow-hidden">
        <table className="w-full text-[11px]">
          <thead>
            <tr className="bg-white/[0.03] text-gray-500">
              <th className="text-left font-medium px-3 py-1.5">ID</th>
              <th className="text-left font-medium px-3 py-1.5">Name</th>
              <th className="text-left font-medium px-3 py-1.5">Type</th>
              <th className="text-left font-medium px-3 py-1.5">Status</th>
              <th className="text-right font-medium px-3 py-1.5">CPU</th>
              <th className="text-right font-medium px-3 py-1.5">RAM</th>
            </tr>
          </thead>
          <tbody>
            {guests.length === 0 && (
              <tr>
                <td colSpan={6} className="px-3 py-3 text-center text-gray-600">
                  No guests
                </td>
              </tr>
            )}
            {guests.map((g) => (
              <tr key={`${g.type}-${g.vmid}`} className="border-t border-white/[0.04]">
                <td className="px-3 py-1.5 telemetry text-gray-400">{g.vmid}</td>
                <td className="px-3 py-1.5 text-gray-200 truncate max-w-[160px]">{g.name}</td>
                <td className="px-3 py-1.5">
                  <span
                    className={`text-[9px] px-1.5 py-0.5 rounded border ${
                      g.type === "vm"
                        ? "text-cyan/70 border-cyan/20 bg-cyan/5"
                        : "text-violet/70 border-violet/20 bg-violet/5"
                    }`}
                  >
                    {g.type === "vm" ? "VM" : "CT"}
                  </span>
                </td>
                <td className="px-3 py-1.5">
                  <span
                    className={`inline-flex items-center gap-1 ${
                      g.status === "running" ? "text-emerald" : "text-gray-500"
                    }`}
                  >
                    <span
                      className={`w-1.5 h-1.5 rounded-full ${
                        g.status === "running" ? "bg-emerald" : "bg-gray-600"
                      }`}
                    />
                    {g.status}
                  </span>
                </td>
                <td className="px-3 py-1.5 text-right telemetry text-gray-300">{g.cpu}%</td>
                <td className="px-3 py-1.5 text-right telemetry text-gray-400">
                  {(g.mem / 1024 ** 3).toFixed(1)}G
                  {g.maxmem > 0 && (
                    <span className="text-gray-600">/{(g.maxmem / 1024 ** 3).toFixed(0)}G</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function ProviderTelemetry({ nodeStatus }: { nodeStatus: ProviderStatusResult }) {
  const entries: [string, string][] = [];

  if (nodeStatus.loadedModels) {
    entries.push(["Loaded Models", String(nodeStatus.loadedModels.length)]);
    for (const m of nodeStatus.loadedModels) {
      if (m.contextLength) entries.push([`  ${m.id} ctx`, m.contextLength.toLocaleString()]);
      if (m.sizeVram) {
        entries.push([`  ${m.id} VRAM`, `${(m.sizeVram / 1024 ** 3).toFixed(1)} GB`]);
      }
    }
  }
  if (nodeStatus.totalModelsInstalled != null) {
    entries.push(["Total Installed", String(nodeStatus.totalModelsInstalled)]);
  }
  if (nodeStatus.credits) {
    const c = nodeStatus.credits;
    if (c.balance != null) entries.push(["Balance", `$${c.balance.toFixed(2)}`]);
    if (c.usageDaily != null) entries.push(["Daily Usage", `$${c.usageDaily.toFixed(2)}`]);
    if (c.usageMonthly != null) entries.push(["Monthly Usage", `$${c.usageMonthly.toFixed(2)}`]);
    if (c.limit != null) entries.push(["Limit", `$${c.limit.toFixed(2)}`]);
  }
  if (nodeStatus.activeSessions != null) {
    entries.push(["Active Sessions", String(nodeStatus.activeSessions)]);
  }
  if (nodeStatus.gatewayStatus) {
    entries.push(["Gateway Status", nodeStatus.gatewayStatus]);
  }
  if (nodeStatus.banks) {
    entries.push(["Banks", nodeStatus.banks.join(", ")]);
  }
  if (nodeStatus.memoryHealth) {
    entries.push(["Memory Health", nodeStatus.memoryHealth]);
  }
  if (nodeStatus.httpStatus) {
    entries.push(["HTTP Status", String(nodeStatus.httpStatus)]);
  }

  if (entries.length === 0) {
    return <span className="text-xs text-gray-600">No telemetry data</span>;
  }

  return (
    <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
      {entries.map(([label, value]) => (
        <div key={label} className="flex items-center justify-between text-[11px]">
          <span className="text-gray-500">{label}</span>
          <span className="telemetry text-gray-300">{value}</span>
        </div>
      ))}
    </div>
  );
}

function GpuDetailCard({ gpu }: { gpu: GpuInfo }) {
  const vramPct = gpu.vramTotalMb > 0 ? (gpu.vramUsedMb / gpu.vramTotalMb) * 100 : 0;
  const powerPct = gpu.powerLimitW > 0 ? (gpu.powerW / gpu.powerLimitW) * 100 : 0;

  return (
    <div className="rounded-lg bg-white/[0.02] border border-white/[0.04] p-3 flex flex-col gap-3">
      {/* GPU header */}
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-gray-300">
          GPU {gpu.index} — {gpu.name}
        </span>
        <span
          className={`telemetry text-xs font-semibold ${
            gpu.tempC > 80 ? "text-rose" : gpu.tempC > 65 ? "text-amber" : "text-emerald"
          }`}
        >
          {gpu.tempC}°C
        </span>
      </div>

      {/* Compute % bar */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-gray-500">Compute</span>
          <span className="telemetry text-gray-400">{gpu.utilizationPct}%</span>
        </div>
        <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${gpu.utilizationPct}%`,
              background:
                gpu.utilizationPct > 80
                  ? "linear-gradient(90deg, #FB7185, #F43F5E)"
                  : gpu.utilizationPct > 50
                    ? "linear-gradient(90deg, #FBBF24, #F59E0B)"
                    : "linear-gradient(90deg, #34D399, #10B981)",
            }}
          />
        </div>
      </div>

      {/* VRAM % bar */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between text-[10px]">
          <span className="text-gray-500">VRAM</span>
          <span className="telemetry text-gray-400">
            {(gpu.vramUsedMb / 1024).toFixed(1)} / {(gpu.vramTotalMb / 1024).toFixed(0)} GB ({vramPct.toFixed(0)}%)
          </span>
        </div>
        <div className="h-2 rounded-full bg-white/[0.06] overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${vramPct}%`,
              background:
                vramPct > 85
                  ? "linear-gradient(90deg, #FB7185, #F43F5E)"
                  : vramPct > 60
                    ? "linear-gradient(90deg, #FBBF24, #F59E0B)"
                    : "linear-gradient(90deg, #22D3EE, #06B6D4)",
            }}
          />
        </div>
      </div>

      {/* Power + Fan readouts */}
      <div className="grid grid-cols-2 gap-3">
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-gray-500">Power</span>
            <span className="telemetry text-gray-400">
              {gpu.powerW.toFixed(0)}W / {gpu.powerLimitW.toFixed(0)}W
            </span>
          </div>
          <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500 bg-violet/60"
              style={{ width: `${Math.min(powerPct, 100)}%` }}
            />
          </div>
        </div>
        <div className="flex flex-col gap-1">
          <div className="flex items-center justify-between text-[10px]">
            <span className="text-gray-500">Fan</span>
            <span className="telemetry text-gray-400">{gpu.fanPct}%</span>
          </div>
          <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
            <div
              className="h-full rounded-full transition-all duration-500 bg-gray-500/40"
              style={{ width: `${gpu.fanPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Active processes */}
      {gpu.processes.length > 0 && (
        <div className="flex flex-col gap-1">
          <span className="text-[10px] text-gray-500 uppercase tracking-wider">
            Processes ({gpu.processes.length})
          </span>
          <div className="flex flex-col gap-0.5">
            {gpu.processes.map((proc) => (
              <div
                key={proc.pid}
                className="flex items-center justify-between text-[10px] px-2 py-1 rounded bg-white/[0.02]"
              >
                <span className="text-gray-400 truncate max-w-[160px]">{proc.name}</span>
                <div className="flex items-center gap-2 shrink-0">
                  <span className="telemetry text-gray-600">PID {proc.pid}</span>
                  <span className="telemetry text-cyan/60">
                    {(proc.vramMb / 1024).toFixed(1)} GB
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}