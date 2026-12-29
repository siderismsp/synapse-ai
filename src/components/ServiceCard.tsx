"use client";

import { useDashboard } from "./DashboardProvider";
import { Sparkline } from "./Sparkline";
import { MemoryConstellation } from "./MemoryConstellation";
import { ServiceIcon } from "./ServiceIcon";
import { memo, useCallback, useEffect, useRef, useState } from "react";
import {
  useHindsightStats,
  CompositionBar,
  HindsightCardKpis,
} from "./HindsightStats";
import type {
  MaskedConnection,
  ProviderStatusResult,
  ServiceEndpoint,
} from "@/lib/types";
import {
  Cpu,
  Cloud,
  Bot,
  Database,
  Globe,
  ExternalLink,
  Search,
  Circle,
  Monitor,
  Pencil,
  Copy,
  Check,
  X,
  Play,
  Plus,
  Server,
  LayoutList,
  ChevronLeft,
  ChevronRight,
  CheckCheck,
  GripVertical,
} from "lucide-react";

const CATEGORY_ICONS: Record<string, React.ReactNode> = {
  "local-engine": <Cpu size={16} />,
  "cloud-router": <Cloud size={16} />,
  agent: <Bot size={16} />,
  memory: <Database size={16} />,
  gpu: <Monitor size={16} />,
  server: <Server size={16} />,
  services: <LayoutList size={16} />,
  generic: <Globe size={16} />,
};

const CATEGORY_COLORS: Record<string, string> = {
  "local-engine": "text-cyan",
  "cloud-router": "text-violet",
  agent: "text-indigo",
  memory: "text-indigo",
  gpu: "text-emerald",
  server: "text-amber",
  services: "text-[#38BDF8]",
  generic: "text-gray-400",
};

const CATEGORY_BADGE_BG: Record<string, string> = {
  "local-engine": "bg-cyan/10 text-cyan/80 border-cyan/20",
  "cloud-router": "bg-violet/10 text-violet/80 border-violet/20",
  agent: "bg-indigo/10 text-indigo/80 border-indigo/20",
  memory: "bg-indigo/10 text-indigo/80 border-indigo/20",
  gpu: "bg-emerald/10 text-emerald/80 border-emerald/20",
  server: "bg-amber/10 text-amber/80 border-amber/20",
  services: "bg-[#38BDF8]/10 text-[#38BDF8]/80 border-[#38BDF8]/20",
  generic: "bg-gray-500/10 text-gray-400 border-gray-500/20",
};

const STATUS_DOT: Record<string, string> = {
  online: "bg-emerald",
  degraded: "bg-amber",
  offline: "bg-rose",
};

const SERVICE_STATUS_DOT: Record<string, string> = {
  green: "bg-emerald",
  yellow: "bg-amber",
  red: "bg-rose",
};

const SERVICE_STATUS_COLOR: Record<string, string> = {
  green: "#34D399",
  yellow: "#FBBF24",
  red: "#FB7185",
};

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const gb = bytes / (1024 ** 3);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 ** 2);
  return `${mb.toFixed(0)} MB`;
}

function formatUsd(val: number): string {
  return `$${val.toFixed(2)}`;
}

interface ServiceCardProps {
  connection: MaskedConnection;
  nodeStatus?: ProviderStatusResult;
  onInspect: (connectionId: string) => void;
  onInspectTab: (connectionId: string, tab: "overview" | "playground") => void;
  onEdit: (connectionId: string) => void;
  /** When set, the card shows the reorder overlay (grid edit mode) */
  reorderMode?: boolean;
  /** Whether the first / last position is unavailable (arrow disabled) */
  atStart?: boolean;
  atEnd?: boolean;
  onMove?: (connectionId: string, dir: -1 | 1) => void;
}

const ServiceCard = memo(function ServiceCard({
  connection,
  nodeStatus,
  onInspect,
  onInspectTab,
  onEdit,
  reorderMode = false,
  atStart = false,
  atEnd = false,
  onMove,
}: ServiceCardProps) {
  const { latencyHistory, gpuHistory, unloadModel, demoMode } = useDashboard();
  const latency = latencyHistory[connection.id] ?? [];
  const gpu = gpuHistory[connection.id];
  const status = nodeStatus?.status ?? "offline";
  const colorClass = CATEGORY_COLORS[connection.category] ?? "text-gray-400";
  const headerIcon = (
    <ServiceIcon
      size={20}
      category={connection.category}
      providerType={connection.type}
      icon={connection.icon}
      faviconUrls={[connection.webUiUrl, connection.baseUrl]}
      className={colorClass}
    />
  );
  const badgeBg = CATEGORY_BADGE_BG[connection.category] ?? CATEGORY_BADGE_BG.generic;
  const dotClass = STATUS_DOT[status] ?? STATUS_DOT.offline;
  const isServices = connection.type === "services";
  const serviceResults = nodeStatus?.services?.endpoints ?? [];
  const serviceConfigured = connection.endpoints ?? [];
  const serviceUp = serviceResults.filter((r) => r.status !== "red").length;

  return (
    <div className="relative surface-panel p-4 flex flex-col gap-3 group hover:border-white/[0.12] transition-colors">
      {reorderMode ? (
        /* Reorder overlay: dim the card body and show left/right arrows */
        <div
          className="absolute inset-0 z-10 rounded-[inherit] bg-[#090B10]/70 backdrop-blur-[2px] flex items-center justify-center gap-6 cursor-default"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            onClick={() => onMove?.(connection.id, -1)}
            disabled={atStart}
            className="p-2 rounded-full border border-white/[0.1] bg-white/[0.05] text-gray-300 hover:text-cyan hover:border-cyan/40 disabled:opacity-25 disabled:pointer-events-none transition-colors"
            title="Move left"
          >
            <ChevronLeft size={16} />
          </button>
          <span className="text-xs text-gray-400 truncate max-w-[110px]">{connection.name}</span>
          <button
            onClick={() => onMove?.(connection.id, 1)}
            disabled={atEnd}
            className="p-2 rounded-full border border-white/[0.1] bg-white/[0.05] text-gray-300 hover:text-cyan hover:border-cyan/40 disabled:opacity-25 disabled:pointer-events-none transition-colors"
            title="Move right"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      ) : (
        <>
          {isServices ? (
            /* Services watchlist header: icon + name + N/N online + status dot */
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <ServiceIcon
                  size={20}
                  category="services"
                  providerType="services"
                  icon={connection.icon}
                  faviconUrls={[connection.webUiUrl, connection.baseUrl]}
                  className="text-[#38BDF8]"
                />
                <span className="font-medium text-sm text-gray-200 truncate">
                  {connection.name}
                </span>
                <span className="telemetry text-[10px] text-gray-600 shrink-0">
                  {serviceUp}/{serviceConfigured.length} online
                </span>
              </div>
              <div className="flex items-center gap-1.5 shrink-0">
                <button
                  onClick={() => onEdit(connection.id)}
                  className="p-1 rounded hover:bg-white/[0.06] text-gray-600 hover:text-gray-400 transition-colors"
                  title="Edit connection"
                >
                  <Pencil size={11} />
                </button>
                <Circle
                  size={7}
                  className={`${dotClass} ${status === "online" ? "led-pulse" : ""}`}
                  fill="currentColor"
                />
              </div>
            </div>
          ) : (
            /* Header row */
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                {headerIcon}
                <span className="font-medium text-sm text-gray-200 truncate max-w-[140px]">
                  {connection.name}
                </span>
              </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {connection.webUiUrl && (
            <a
              href={connection.webUiUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="p-1 rounded hover:bg-white/[0.06] text-gray-600 hover:text-gray-400 transition-colors"
              title="Open Web UI"
              onClick={(e) => e.stopPropagation()}
            >
              <ExternalLink size={12} />
            </a>
          )}
          {/* Muted ping badge (shown for every card; the sparkline may show real activity instead) */}
          {status === "online" && latency.length > 0 && (
            <span className="telemetry text-[9px] text-gray-600" title="Ping latency">
              {latency[latency.length - 1]}ms
            </span>
          )}
          <button
            onClick={() => onEdit(connection.id)}
            className="p-1 rounded hover:bg-white/[0.06] text-gray-600 hover:text-gray-400 transition-colors"
            title="Edit connection"
          >
            <Pencil size={11} />
          </button>
          <Circle
            size={7}
            className={`${dotClass} ${status === "online" ? "led-pulse" : ""}`}
            fill="currentColor"
          />
          {demoMode && (
            <span className="text-[9px] uppercase tracking-wider text-violet/50 font-medium">
              demo
            </span>
          )}
        </div>
      </div>
          )}

      {/* Category badge (services cards get a "watchlist" badge) */}
      <div className="flex items-center gap-2">
        <span
          className={`inline-flex px-2 py-0.5 rounded text-[10px] font-medium border ${
            isServices
              ? "bg-[#38BDF8]/10 text-[#38BDF8]/80 border-[#38BDF8]/20"
              : badgeBg
          }`}
        >
          {isServices ? "watchlist" : connection.category}
        </span>
      </div>

      {/* Full-width metric sparkline (GPU cards get dual load/temp series;
          services cards skip it — per-endpoint sparklines live in rows) */}
      {isServices ? null : connection.category === "gpu" && gpu ? (
        <GpuSparklines load={gpu.load} temp={gpu.temp} />
      ) : (
        <MetricSparkline connection={connection} latency={latency} status={status} />
      )}

      {/* Provider-aware telemetry block */}
      <TelemetryBlock
        connection={connection}
        nodeStatus={nodeStatus}
        onUnload={unloadModel}
      />

      {/* Action footer */}
      <div className="flex items-center gap-2 mt-auto pt-2 border-t border-white/[0.04]">
        <button
          onClick={() => onInspect(connection.id)}
          className="flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded-md text-xs font-medium bg-white/[0.04] hover:bg-white/[0.08] text-gray-300 transition-colors"
        >
          <Search size={12} />
          Inspect
        </button>
        {isServices && (
          <button
            onClick={() => onInspectTab(connection.id, "overview")}
            className="flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded-md text-xs font-medium bg-cyan/10 text-cyan/90 hover:bg-cyan/20 transition-colors"
            title="Open the watchlist manager to add endpoints"
          >
            <Plus size={11} />
            Add Service
          </button>
        )}
        {(connection.category === "local-engine" ||
          connection.type === "openai-compat" ||
          connection.type === "ollama") && (
          <button
            onClick={() => onInspectTab(connection.id, "playground")}
            className="flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded-md text-xs font-medium bg-cyan/10 text-cyan/90 hover:bg-cyan/20 transition-colors"
          >
            <Play size={11} />
            Playground
          </button>
        )}
        {/* Services cards skip Open UI — each endpoint row links to its own service */}
        {!isServices && connection.webUiUrl && (
          <a
            href={connection.webUiUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 whitespace-nowrap px-2.5 py-1 rounded-md text-xs font-medium bg-white/[0.04] hover:bg-white/[0.08] text-gray-300 transition-colors"
          >
            Open UI
            <ExternalLink size={11} />
          </a>
        )}
      </div>
        </>
      )}
    </div>
  );
});

/**
 * Full-width metric sparkline with a label row above it.
 * Hindsight cards plot real ingestion activity from the read-only
 * memories-timeseries proxy (7d); all other nodes plot ping latency.
 */
function MetricSparkline({
  connection,
  latency,
  status,
}: {
  connection: MaskedConnection;
  latency: number[];
  status: string;
}) {
  const isHindsight = connection.type === "hindsight";
  const [ingestion, setIngestion] = useState<{ data: number[]; perDay: number } | null>(
    null,
  );

  useEffect(() => {
    if (!isHindsight) return;
    let cancelled = false;
    fetch(`/api/hindsight/${connection.id}/timeseries?period=7d`)
      .then(async (res) => {
        const json = (await res.json()) as {
          buckets?: Array<{ world: number; experience: number; observation: number }>;
        };
        if (cancelled || !res.ok || !json.buckets) return;
        const totals = json.buckets.map(
          (b) => (b.world ?? 0) + (b.experience ?? 0) + (b.observation ?? 0),
        );
        if (totals.length === 0) return;
        const perDay = Math.round(
          totals.reduce((a, b) => a + b, 0) / Math.max(totals.length, 1),
        );
        setIngestion({ data: totals, perDay });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [connection.id, isHindsight]);

  const color = status === "online" ? "#22D3EE" : "#FB7185";

  if (isHindsight && ingestion) {
    return (
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-[9px] uppercase tracking-wider text-gray-600">
            Ingestion 7d
          </span>
          <span className="telemetry text-[10px] text-gray-400">
            ~{ingestion.perDay} mem/day
          </span>
        </div>
        <Sparkline data={ingestion.data} color={color} height={28} />
      </div>
    );
  }

  // GPU nodes contribute combined average load (%) to the rolling history,
  // so label and unit switch accordingly. Proxmox nodes contribute host CPU.
  // Custom-json nodes contribute their configured numeric field (or latency).
  const isGpu = connection.category === "gpu";
  const isProxmox = connection.type === "proxmox";
  const isCustomJson = connection.type === "custom-json";
  const customJsonPath = connection.cardMetrics?.sparklinePath ?? null;
  const customJsonLabel = customJsonPath
    ? (customJsonPath.split(".").pop() ?? customJsonPath).replace(/[_-]+/g, " ")
    : null;
  const latest = latency.length > 0 ? latency[latency.length - 1] : null;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <span className="text-[9px] uppercase tracking-wider text-gray-600">
          {isProxmox
            ? "Host CPU"
            : isGpu
              ? "GPU Load"
              : isCustomJson && customJsonLabel
                ? customJsonLabel
                : "Latency"}
        </span>
        <span className="telemetry text-[10px] text-gray-400">
          {latest != null
            ? isProxmox || isGpu
              ? `${latest}%`
              : isCustomJson && !customJsonPath
                ? `${latest}ms`
                : isCustomJson && customJsonPath
                  ? String(latest)
                  : `${latest}ms`
            : "—"}
        </span>
      </div>
      <Sparkline
        data={latency}
        color={color}
        height={28}
        yRange={isProxmox ? [0, 100] : undefined}
      />
    </div>
  );
}

/** Thermal color: cyan/emerald <70°C, amber 70–82°C, red ≥83°C */
function tempColor(tempC: number): string {
  if (tempC >= 83) return "#FB7185";
  if (tempC >= 70) return "#FBBF24";
  return "#34D399";
}

/** Dual rolling sparklines for gpu nodes: load % (fixed 0–100) + peak temp °C */
function GpuSparklines({ load, temp }: { load: number[]; temp: number[] }) {
  const latestLoad = load.length > 0 ? load[load.length - 1] : null;
  const latestTemp = temp.length > 0 ? temp[temp.length - 1] : null;

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-[9px] uppercase tracking-wider text-gray-600">
            GPU Activity
          </span>
          <span className="telemetry text-[10px] text-gray-400">
            {latestLoad != null ? `${latestLoad}%` : "—"}
          </span>
        </div>
        <Sparkline
          data={load}
          color="#34D399"
          height={24}
          yRange={[0, 100]}
        />
      </div>
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-[9px] uppercase tracking-wider text-gray-600">
            Peak Temp
          </span>
          <span
            className="telemetry text-[10px]"
            style={{ color: latestTemp != null ? tempColor(latestTemp) : undefined }}
          >
            {latestTemp != null ? `${latestTemp}°C` : "—"}
          </span>
        </div>
        <Sparkline
          data={temp}
          color={latestTemp != null ? tempColor(latestTemp) : "#34D399"}
          height={24}
          yRange={[30, 95]}
        />
      </div>
    </div>
  );
}

/** Compact Hindsight panel: KPIs + composition bar above the mini constellation */
function HindsightCompactPanel({ connectionId }: { connectionId: string }) {
  const { stats } = useHindsightStats(connectionId);
  const [banks, setBanks] = useState<string[]>([]);
  const [bank, setBank] = useState<string | null>(null);

  // Fetch available banks (read-only) for the compact switcher
  useEffect(() => {
    let cancelled = false;
    fetch(`/api/hindsight/${connectionId}/banks`)
      .then(async (res) => {
        const data = (await res.json()) as { banks?: string[] };
        if (!cancelled && res.ok && data.banks) setBanks(data.banks);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [connectionId]);

  return (
    <div className="flex flex-col gap-2">
      {stats ? (
        <>
          <HindsightCardKpis stats={stats} />
          <CompositionBar nodesByFactType={stats.nodesByFactType} compact />
        </>
      ) : (
        <div className="h-2 rounded-full bg-white/[0.04] animate-pulse" />
      )}
      {banks.length > 1 && (
        <select
          value={bank ?? ""}
          onChange={(e) => setBank(e.target.value || null)}
          className="self-start text-[10px] bg-transparent border border-white/[0.08] rounded px-1.5 py-0.5 text-gray-400 hover:text-gray-200 transition-colors cursor-pointer max-w-[140px]"
          title="Switch memory bank"
        >
          <option value="">default bank</option>
          {banks.map((b) => (
            <option key={b} value={b}>
              {b}
            </option>
          ))}
        </select>
      )}
      <MemoryConstellation
        connectionId={connectionId}
        bankId={bank ?? undefined}
        mode="compact"
        height={100}
      />
    </div>
  );
}

/** Compact context length badge: 262144 → "262k" */
function formatCtx(ctx: number): string {
  if (ctx >= 1000000) return `${Math.round(ctx / 100000) / 10}m`.replace(".0m", "m");
  if (ctx >= 1000) return `${Math.round(ctx / 1000)}k`;
  return String(ctx);
}

/** One-click copy button with brief "copied" checkmark feedback */
function CopyButton({ text, title }: { text: string; title: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      onClick={() => {
        navigator.clipboard
          ?.writeText(text)
          .then(() => {
            setCopied(true);
            setTimeout(() => setCopied(false), 1200);
          })
          .catch(() => undefined);
      }}
      className="p-0.5 rounded text-gray-600 hover:text-gray-300 hover:bg-white/[0.06] transition-colors shrink-0"
      title={title}
    >
      {copied ? <Check size={10} className="text-emerald" /> : <Copy size={10} />}
    </button>
  );
}

/** Format uptime seconds as "12d 4h" / "3h 12m" / "45m" */
function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}m`;
  return `${m}m`;
}

function memBarColor(pct: number): string {
  if (pct >= 90) return "linear-gradient(90deg, #FB7185, #F43F5E)";
  if (pct >= 75) return "linear-gradient(90deg, #FBBF24, #F59E0B)";
  return "linear-gradient(90deg, #22D3EE, #06B6D4)";
}

/** Proxmox card body: memory bar, guest counts, compact running-guest list */
function ProxmoxCompactPanel({
  nodeStatus,
  connection,
}: {
  nodeStatus: ProviderStatusResult;
  connection: MaskedConnection;
}) {
  const px = nodeStatus.proxmox;
  if (!px) {
    return <div className="text-xs text-gray-600 telemetry">Waiting for data…</div>;
  }

  const runningVms = px.vms.filter((g) => g.status === "running");
  const runningLxcs = px.lxcs.filter((g) => g.status === "running");
  const guests = [...runningVms, ...runningLxcs].sort((a, b) => a.vmid - b.vmid);

  // Compact hardware subtitle, e.g. "Intel Xeon E5-2650 v4 @ 2.20GHz · 32T"
  const threadCount = px.cpuThreads ?? 0;
  const hardwareLine = [px.cpuModel, threadCount > 0 ? `${threadCount}T` : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex flex-col gap-2">
      {/* Host hardware subtitle */}
      {hardwareLine && (
        <div
          className="text-[10px] text-gray-500 truncate"
          title={hardwareLine}
        >
          {hardwareLine}
        </div>
      )}

      {/* Memory bar */}
      <div className="flex flex-col gap-1">
        <div className="flex items-center justify-between">
          <span className="text-[9px] uppercase tracking-wider text-gray-600">
            Memory
            {connection.memoryType && (
              <span className="ml-1 normal-case tracking-normal text-gray-500">
                · {connection.memoryType}
              </span>
            )}
          </span>
          <span className="telemetry text-[10px] text-gray-400">
            {px.memUsedGb} / {px.memTotalGb} GB
          </span>
        </div>
        <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${Math.min(px.memPercent, 100)}%`,
              background: memBarColor(px.memPercent),
            }}
          />
        </div>
      </div>

      {/* Guest summary */}
      <div className="flex items-center justify-between text-[10px] telemetry">
        <span className="text-gray-400">
          {runningVms.length}/{px.vms.length} VMs · {runningLxcs.length}/{px.lxcs.length} LXCs
        </span>
        <span className="text-gray-600" title={`Node ${px.nodeName} uptime`}>
          up {formatUptime(px.uptimeSeconds)}
        </span>
      </div>

      {/* Compact running guest list */}
      <div className="flex flex-col gap-1 max-h-[88px] overflow-y-auto custom-scroll -mr-1 pr-1">
        {guests.length === 0 && (
          <span className="text-[10px] text-gray-600">No running guests</span>
        )}
        {guests.map((g) => (
          <div key={`${g.type}-${g.vmid}`} className="flex items-center gap-1.5">
            <Circle size={5} className="bg-emerald shrink-0" fill="currentColor" />
            <span className="text-[10px] text-gray-300 truncate flex-1 telemetry">
              {g.name}
            </span>
            <span
              className={`text-[8px] px-1 rounded border ${
                g.type === "vm"
                  ? "text-cyan/70 border-cyan/20 bg-cyan/5"
                  : "text-violet/70 border-violet/20 bg-violet/5"
              }`}
            >
              {g.type === "vm" ? "VM" : "CT"}
            </span>
            <span className="telemetry text-[9px] text-gray-500 w-7 text-right">
              {g.cpu}%
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}

/** Tiny inline latency sparkline for one watchlist endpoint (last 20 samples) */
function MiniEndpointSpark({ data, color }: { data: number[]; color: string }) {
  if (data.length < 2) {
    return <span className="w-10" />;
  }
  return (
    <span className="w-10 shrink-0" title={`${data.length} samples`}>
      <Sparkline data={data} color={color} height={14} />
    </span>
  );
}

/** Inline quick-edit row for a single endpoint (host / port / name) */
function EndpointQuickEdit({
  ep,
  onSave,
  onCancel,
}: {
  ep: ServiceEndpoint;
  onSave: (patch: Partial<ServiceEndpoint>) => Promise<void>;
  onCancel: () => void;
}) {
  const [name, setName] = useState(ep.name);
  const [host, setHost] = useState(ep.host);
  const [port, setPort] = useState(String(ep.port));
  const [busy, setBusy] = useState(false);

  return (
    <div
      className="flex items-center gap-1 px-1.5 py-1 rounded-md bg-white/[0.04] border border-white/[0.08]"
      onClick={(e) => e.stopPropagation()}
    >
      <input
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="w-16 min-w-0 px-1 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-[10px] text-gray-200 focus:outline-none focus:border-cyan/40"
        title="Service name"
      />
      <input
        value={host}
        onChange={(e) => setHost(e.target.value)}
        className="flex-1 min-w-0 px-1 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-[10px] telemetry text-gray-200 focus:outline-none focus:border-cyan/40"
        title="Host / IP"
      />
      <input
        value={port}
        onChange={(e) => setPort(e.target.value)}
        inputMode="numeric"
        className="w-12 min-w-0 px-1 py-0.5 rounded bg-white/[0.05] border border-white/[0.08] text-[10px] telemetry text-gray-200 focus:outline-none focus:border-cyan/40"
        title="Port"
      />
      <button
        onClick={async () => {
          const parsedPort = parseInt(port, 10);
          if (!host.trim() || Number.isNaN(parsedPort)) return;
          setBusy(true);
          try {
            await onSave({ name: name.trim() || ep.name, host: host.trim(), port: parsedPort });
          } finally {
            setBusy(false);
          }
        }}
        disabled={busy}
        className="p-1 rounded text-emerald hover:bg-emerald/10 transition-colors disabled:opacity-40"
        title="Save"
      >
        <Check size={11} />
      </button>
      <button
        onClick={onCancel}
        className="p-1 rounded text-gray-500 hover:bg-white/[0.06] transition-colors"
        title="Cancel"
      >
        <X size={11} />
      </button>
    </div>
  );
}

function ServicesCompactPanel({
  connection,
  nodeStatus,
}: {
  connection: MaskedConnection;
  nodeStatus?: ProviderStatusResult;
}) {
  const { updateConnection, refresh, logActivity } = useDashboard();
  const [editingId, setEditingId] = useState<string | null>(null);
  // Rolling per-endpoint latency history (last 20 samples), client-side only
  const [history, setHistory] = useState<Record<string, number[]>>({});
  const lastCheckedRef = useRef<string | null>(null);
  const results = nodeStatus?.services?.endpoints ?? [];
  const configured = connection.endpoints ?? [];

  useEffect(() => {
    const checkedAt = nodeStatus?.services?.endpoints?.[0]?.checkedAt;
    if (!checkedAt || lastCheckedRef.current === checkedAt) return;
    lastCheckedRef.current = checkedAt;
    setHistory((prev) => {
      const next = { ...prev };
      for (const r of nodeStatus?.services?.endpoints ?? []) {
        const arr = [...(next[r.id] ?? [])];
        if (r.latencyMs != null) arr.push(r.latencyMs);
        else arr.push(Number.NaN); // DOWN marker keeps the window aligned
        if (arr.length > 20) arr.splice(0, arr.length - 20);
        next[r.id] = arr;
      }
      return next;
    });
  }, [nodeStatus]);

  const endpointHistory = history;

  const saveEndpoints = async (next: ServiceEndpoint[]) => {
    await updateConnection(connection.id, { endpoints: next });
    await refresh();
  };

  const saveQuickEdit = async (epId: string, patch: Partial<ServiceEndpoint>) => {
    const next = configured.map((ep) => (ep.id === epId ? { ...ep, ...patch } : ep));
    await saveEndpoints(next);
    logActivity({
      category: "system",
      connectionId: connection.id,
      nodeLabel: connection.name,
      message: `Updated endpoint ${patch.name ?? epId}`,
    });
    setEditingId(null);
  };

  if (configured.length === 0) {
    return (
      <div className="text-xs text-gray-600">
        No endpoints yet — open Inspect to add services to watch.
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      {configured.map((ep) => {
        const result = results.find((r) => r.id === ep.id);
        const status = result?.status ?? "red";
        const rawHistory = endpointHistory[ep.id] ?? [];
        const history = rawHistory.filter((v) => !Number.isNaN(v));
        const latencyText =
          result == null ? "…" : result.latencyMs == null ? "DOWN" : `${result.latencyMs}ms`;
        const upSamples = rawHistory.filter((v) => !Number.isNaN(v)).length;
        const tooltip = result
          ? `${result.statusCode != null ? `HTTP ${result.statusCode}` : "unreachable"}${
              rawHistory.length > 0 ? ` · ${upSamples}/${rawHistory.length} up` : ""
            }`
          : "waiting for first check";
        return (
          <div key={ep.id} className="flex flex-col gap-1">
            {editingId === ep.id ? (
              <EndpointQuickEdit
                ep={ep}
                onSave={(patch) => saveQuickEdit(ep.id, patch)}
                onCancel={() => setEditingId(null)}
              />
            ) : (
              (() => {
                const isHttp = ep.protocol === "http" || ep.protocol === "https";
                const epUrl = `${ep.protocol}://${ep.host}:${ep.port}${ep.path ?? "/"}`;
                const rowInner = (
                  <>
                    <Circle
                      size={6}
                      className={`${SERVICE_STATUS_DOT[status]} shrink-0 ${status === "red" ? "" : "led-pulse"}`}
                      fill="currentColor"
                    />
                    <ServiceIcon
                      size={16}
                      category="services"
                      faviconUrls={[epUrl]}
                    />
                    <span className="text-[11px] text-gray-200 truncate max-w-[90px]">
                      {ep.name}
                    </span>
                    <span className="telemetry text-[9px] text-gray-600 truncate flex-1">
                      {ep.host}:{ep.port}
                    </span>
                    <MiniEndpointSpark data={history} color={SERVICE_STATUS_COLOR[status]} />
                    <span className="telemetry text-[9px] text-gray-500 w-10 text-right shrink-0">
                      {latencyText}
                    </span>
                    <button
                      onClick={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        setEditingId(ep.id);
                      }}
                      className="p-0.5 rounded text-gray-700 hover:text-gray-300 hover:bg-white/[0.06] opacity-0 group-hover/row:opacity-100 transition-all shrink-0"
                      title="Quick edit endpoint"
                    >
                      <Pencil size={9} />
                    </button>
                  </>
                );
                const rowCls =
                  "group/row flex items-center gap-1.5 px-1.5 py-1 rounded-md hover:bg-white/[0.04] transition-colors";
                return isHttp ? (
                  <a
                    href={`${ep.protocol}://${ep.host}:${ep.port}${ep.path ?? "/"}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={rowCls}
                    title={tooltip}
                  >
                    {rowInner}
                  </a>
                ) : (
                  <div className={rowCls} title={tooltip}>
                    {rowInner}
                  </div>
                );
              })()
            )}
          </div>
        );
      })}
    </div>
  );
}

/** Compact engine panel for local-engine (OpenAI-compatible) cards:
 *  model rows with per-model metadata (ctx window, modalities) + a stats
 *  strip from the real /v1/models payload. */
function EngineCompactPanel({ nodeStatus }: { nodeStatus: ProviderStatusResult }) {
  const models = nodeStatus.loadedModels ?? [];
  const raw =
    nodeStatus.rawPayload && typeof nodeStatus.rawPayload === "object"
      ? (nodeStatus.rawPayload as Record<string, unknown>)
      : null;

  // Engine stats from the real payload, if the engine exposes them
  const objectField = (keys: string[]): string | null => {
    if (!raw) return null;
    for (const k of keys) {
      const v = raw[k];
      if (typeof v === "string" || typeof v === "number") return String(v);
    }
    return null;
  };
  const engineVersion = objectField(["version", "server_version", "engine_version"]);

  const stats: [string, string][] = [];
  stats.push(["Models", String(nodeStatus.totalModelsInstalled ?? models.length)]);
  const maxCtx = models.reduce(
    (max, m) => Math.max(max, m.contextLength ?? 0),
    0,
  );
  if (maxCtx > 0) stats.push(["Max ctx", formatCtx(maxCtx)]);
  if (engineVersion) stats.push(["Engine", engineVersion]);

  const modalities = new Set<string>();
  for (const m of models) for (const mod of m.modalities ?? []) modalities.add(mod);

  return (
    <div className="flex flex-col gap-2">
      {/* Engine stats strip */}
      <div className="grid grid-cols-3 gap-2">
        {stats.map(([label, value]) => (
          <div
            key={label}
            className="flex flex-col gap-0.5 px-2 py-1 rounded-md bg-white/[0.03] border border-white/[0.05]"
          >
            <span className="text-[9px] uppercase tracking-wider text-gray-600">
              {label}
            </span>
            <span className="telemetry text-[11px] text-gray-300 truncate" title={value}>
              {value}
            </span>
          </div>
        ))}
      </div>

      {/* Model rows with metadata badges */}
      {models.length === 0 ? (
        <span className="text-xs text-gray-600">No models loaded</span>
      ) : (
        <div className="flex flex-col gap-1">
          {models.slice(0, 6).map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Circle
                  size={6}
                  className={nodeStatus.status === "online" ? "bg-emerald" : "bg-gray-600"}
                  fill="currentColor"
                />
                <span className="text-xs text-gray-300 truncate telemetry" title={m.id}>
                  {m.id}
                </span>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                {m.contextLength != null && (
                  <span className="text-[9px] px-1 py-0.5 rounded bg-white/[0.05] border border-white/[0.06] text-gray-500 telemetry">
                    {formatCtx(m.contextLength)} ctx
                  </span>
                )}
                {m.modalities?.map((mod) => (
                  <span
                    key={mod}
                    className="text-[9px] px-1 py-0.5 rounded bg-cyan/[0.07] border border-cyan/15 text-cyan/70"
                    title={`Modality: ${mod}`}
                  >
                    {mod}
                  </span>
                ))}
              </div>
            </div>
          ))}
          {models.length > 6 && (
            <span className="text-[10px] text-gray-600 telemetry">
              +{models.length - 6} more
            </span>
          )}
        </div>
      )}

      {/* Modality summary when any model reports modalities */}
      {modalities.size > 0 && (
        <span className="text-[10px] text-gray-600 telemetry truncate">
          {[...modalities].join(" · ")}
        </span>
      )}
    </div>
  );
}

/** Compact panel for agent cards (Hermes): stat strip (version / gateway /
 *  platforms / errors) from the /api/status payload, component status rows
 *  with green-amber-rose dots, and a muted links/release/last-check line.
 *  Falls back to legacy raw payload fields on older Hermes versions. */
function AgentCompactPanel({
  nodeStatus,
  connection,
}: {
  nodeStatus: ProviderStatusResult;
  connection: MaskedConnection;
}) {
  const hermes = nodeStatus.hermes;
  const raw =
    nodeStatus.rawPayload && typeof nodeStatus.rawPayload === "object"
      ? (nodeStatus.rawPayload as Record<string, unknown>)
      : {};
  const connectsTo = connection.connectsTo ?? [];

  // Prefer the normalized /api/status payload; fall back to legacy fields.
  const legacyPlatforms =
    raw._platforms != null && typeof raw._platforms === "object"
      ? (raw._platforms as { configured?: number; connected?: number })
      : null;
  const version =
    hermes?.version ??
    (typeof raw._version === "string" ? raw._version : null);
  const gatewayState = hermes?.gatewayState ?? nodeStatus.gatewayStatus ?? null;
  const platforms = hermes?.platforms ?? legacyPlatforms;
  const recentErrors = hermes?.recentErrors ?? null;

  // Component states: normalized list first, legacy raw map as fallback.
  const componentRows: [string, string][] = [];
  if (hermes?.components?.length) {
    for (const c of hermes.components) componentRows.push([c.name, c.status]);
  } else {
    const comps =
      raw.components != null && typeof raw.components === "object"
        ? (raw.components as Record<string, Record<string, unknown>>)
        : undefined;
    if (comps) {
      for (const [name, comp] of Object.entries(comps)) {
        const state =
          typeof comp.state === "string"
            ? comp.state
            : typeof comp.status === "string"
              ? comp.status
              : null;
        if (state) componentRows.push([name, state]);
      }
    }
  }

  const statusDotClass = (state: string) =>
    state === "ok" || state === "up" || state === "running" || state === "healthy"
      ? "bg-emerald"
      : state === "degraded" || state === "warning"
        ? "bg-amber"
        : "bg-rose";

  const cells: [string, React.ReactNode][] = [];
  if (version) cells.push(["Version", version]);
  if (gatewayState) cells.push(["Gateway", gatewayState]);
  if (platforms) {
    const allUp =
      platforms.connected != null &&
      platforms.configured != null &&
      platforms.connected === platforms.configured;
    cells.push([
      "Platforms",
      <span key="plat" className={allUp ? "text-emerald" : "text-amber"}>
        {platforms.connected ?? 0}/{platforms.configured ?? 0}
      </span>,
    ]);
  }
  if (recentErrors != null)
    cells.push([
      "Errors",
      <span key="errs" className={recentErrors === 0 ? "text-emerald" : "text-amber"}>
        {recentErrors}
      </span>,
    ]);

  // Muted metadata line: links / release / last check.
  const meta: string[] = [];
  if (connectsTo.length > 0)
    meta.push(`${connectsTo.length} link${connectsTo.length > 1 ? "s" : ""}`);
  if (hermes?.releaseDate) meta.push(`Release ${hermes.releaseDate}`);
  if (nodeStatus.timestamp)
    meta.push(
      `Last check ${new Date(nodeStatus.timestamp).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
      })}`,
    );

  return (
    <div className="flex flex-col gap-2">
      {/* Structured stat grid (VAULT/GPU-style stat cells) */}
      {cells.length > 0 && (
        <div className="grid grid-cols-2 gap-1.5">
          {cells.map(([label, value]) => (
            <div
              key={label}
              className="flex flex-col gap-0.5 px-2 py-1 rounded-md bg-white/[0.03] border border-white/[0.05] min-w-0"
            >
              <span className="text-[9px] uppercase tracking-wider text-gray-600">
                {label}
              </span>
              <span className="telemetry text-[11px] text-gray-300 truncate">
                {value}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Component status rows with green/amber/rose dots */}
      {componentRows.length > 0 && (
        <div className="flex flex-col gap-1">
          {componentRows.slice(0, 8).map(([name, state]) => (
            <div key={name} className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <Circle
                  size={6}
                  className={statusDotClass(state)}
                  fill="currentColor"
                />
                <span className="text-xs text-gray-300 truncate">{name}</span>
              </div>
              <span className="shrink-0 text-[9px] px-1 py-0.5 rounded bg-white/[0.05] border border-white/[0.06] text-gray-500 telemetry">
                {state}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Muted metadata: links / release / last check */}
      {meta.length > 0 && (
        <span
          className="text-[10px] text-gray-600 telemetry truncate"
          title={connectsTo.length > 0 ? connectsTo.join(", ") : undefined}
        >
          {meta.join(" · ")}
        </span>
      )}
    </div>
  );
}

/** Safely walk a dot-separated path into a payload, matching the longest
 *  literal key at each level so JSON keys containing dots (e.g. Frigate's
 *  `cpu_usages["frigate.full_system"]`) resolve reliably. Probe paths escape
 *  such keys as `key\0.1`, which also resolves here. */
export function getPathValue(payload: unknown, path: string): unknown {
  if (!path) return undefined;
  // First pass: honor the probe route's \0. escape marker when present
  if (path.includes("\0")) {
    const parts = path.split("\0").flatMap((p) => (p.startsWith(".") ? [p.slice(1)] : [p]));
    let cursor: unknown = payload;
    for (const part of parts.filter(Boolean)) {
      if (cursor == null || typeof cursor !== "object") return undefined;
      cursor = (cursor as Record<string, unknown>)[part];
    }
    return cursor;
  }
  // Second pass: segment-by-segment with longest-prefix key matching
  let cursor: unknown = payload;
  let rest = path;
  while (rest.length > 0) {
    if (cursor == null || typeof cursor !== "object" || Array.isArray(cursor)) return undefined;
    const obj = cursor as Record<string, unknown>;
    // Longest literal key that matches the start of the remainder
    let matchedKey: string | null = null;
    for (const key of Object.keys(obj)) {
      if (
        rest === key ||
        rest.startsWith(`${key}.`) ||
        rest.startsWith(`${key}[`)
      ) {
        if (!matchedKey || key.length > matchedKey.length) matchedKey = key;
      }
    }
    if (!matchedKey) return undefined;
    cursor = obj[matchedKey];
    rest = rest.slice(matchedKey.length);
    while (rest.startsWith(".")) rest = rest.slice(1);
  }
  return cursor;
}

/** Format a scalar stat value per the configured format */
function formatStatValue(
  value: unknown,
  format: string,
): string | null {
  if (value == null) return null;
  switch (format) {
    case "ms":
      return typeof value === "number" ? `${Math.round(value)}ms` : null;
    case "percent":
      return typeof value === "number" ? `${Math.round(value * 10) / 10}%` : null;
    case "bytes": {
      if (typeof value !== "number") return null;
      if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(1)} GB`;
      if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(0)} MB`;
      if (value >= 1024) return `${(value / 1024).toFixed(0)} KB`;
      return `${value} B`;
    }
    case "mb": {
      // Auto-scale within the MB→TB range (1024-based): 46.6 → "46.6 MB"
      if (typeof value !== "number") return null;
      if (value >= 1024 ** 2 * 1024) return `${(value / 1024 ** 3).toFixed(2)} TB`;
      if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(2)} GB`;
      return `${Math.round(value * 10) / 10} MB`;
    }
    case "gb": {
      // Auto-scale within the GB→TB range (1024-based)
      if (typeof value !== "number") return null;
      if (value >= 1024 ** 2 * 1024) return `${(value / 1024 ** 3).toFixed(2)} TB`;
      return `${Math.round((value / 1024 ** 2) * 100) / 100} GB`;
    }
    case "duration": {
      if (typeof value !== "number") return null;
      const s = Math.round(value);
      const d = Math.floor(s / 86400);
      const h = Math.floor((s % 86400) / 3600);
      const m = Math.floor((s % 3600) / 60);
      if (d > 0) return `${d}d ${h}h`;
      if (h > 0) return `${h}h ${m}m`;
      if (m > 0) return `${m}m ${s % 60}s`;
      return `${s}s`;
    }
    default: {
      // Auto: commas + trimmed decimals (4818295.3 → "4,818,295.3")
      if (typeof value === "number") {
        if (!Number.isFinite(value)) return null;
        const rounded = Math.round(value * 100) / 100;
        return rounded.toLocaleString("en-US", {
          maximumFractionDigits: 2,
        });
      }
      if (typeof value === "boolean") return value ? "Yes" : "No";
      return String(value);
    }
  }
}

/** Custom JSON endpoint card body: sparkline stat, stat strip, pill list */
function CustomJsonPanel({
  connection,
  nodeStatus,
}: {
  connection: MaskedConnection;
  nodeStatus: ProviderStatusResult;
}) {
  const metrics = nodeStatus.cardMetrics ?? connection.cardMetrics;
  const raw = nodeStatus.rawPayload;
  if (!metrics || raw == null) {
    return (
      <div className="text-xs text-gray-600 telemetry">
        No metric mapping configured — edit the connection to pick fields.
      </div>
    );
  }

  const stats = metrics.stats ?? [];
  const statCells: { label: string; value: string }[] = [];
  for (const stat of stats.slice(0, 4)) {
    const formatted = formatStatValue(getPathValue(raw, stat.path), stat.format);
    if (formatted != null) {
      statCells.push({ label: stat.label || stat.path, value: formatted });
    }
  }

  // Pill list from the configured array field
  const listItems: string[] = [];
  let listDisplayKey: string | null = null;
  if (metrics.listPath) {
    const arr = getPathValue(raw, metrics.listPath);
    if (Array.isArray(arr)) {
      for (const item of arr.slice(0, 12)) {
        if (item && typeof item === "object") {
          const found: string | null =
            ["name", "id", "model", "title", "status", "label"].find(
              (k) =>
                k in (item as Record<string, unknown>) &&
                typeof (item as Record<string, unknown>)[k] !== "object",
            ) ?? null;
          if (found) {
            if (!listDisplayKey) listDisplayKey = found;
            listItems.push(String((item as Record<string, unknown>)[found]));
          }
        } else if (item != null) {
          listItems.push(String(item));
        }
      }
    }
  }

  return (
    <div className="flex flex-col gap-2">
      {statCells.length > 0 && (
        <div
          className={`grid gap-2 ${statCells.length >= 3 ? "grid-cols-3" : "grid-cols-2"}`}
        >
          {statCells.map((cell) => (
            <div
              key={cell.label}
              className="flex flex-col gap-0.5 px-2 py-1 rounded-md bg-white/[0.03] border border-white/[0.05]"
            >
              <span className="text-[9px] uppercase tracking-wider text-gray-600 truncate">
                {cell.label}
              </span>
              <span className="telemetry text-[11px] text-gray-300 truncate" title={cell.value}>
                {cell.value}
              </span>
            </div>
          ))}
        </div>
      )}
      {listItems.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {listItems.map((item, i) => (
            <span
              key={`${item}-${i}`}
              className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.06] text-[9px] telemetry text-gray-400 max-w-[120px] truncate"
              title={item}
            >
              {item}
            </span>
          ))}
        </div>
      )}
      {statCells.length === 0 && listItems.length === 0 && (
        <span className="text-xs text-gray-600">No configured fields found in response</span>
      )}
    </div>
  );
}

function TelemetryBlock({
  connection,
  nodeStatus,
  onUnload,
}: {
  connection: MaskedConnection;
  nodeStatus?: ProviderStatusResult;
  onUnload: (connectionId: string, model: string) => Promise<boolean>;
}) {
  if (!nodeStatus) {
    return <div className="text-xs text-gray-600 telemetry">Waiting for data…</div>;
  }

  if (nodeStatus.error) {
    return (
      <div className="text-xs text-rose/80 telemetry truncate" title={nodeStatus.error}>
        {nodeStatus.error}
      </div>
    );
  }

  // Custom JSON endpoint: stat strip + pill list from the configured mapping
  if (connection.type === "custom-json") {
    return <CustomJsonPanel connection={connection} nodeStatus={nodeStatus} />;
  }

  // Hindsight memory constellation (compact)
  if (connection.type === "hindsight") {
    return (
      <HindsightCompactPanel connectionId={connection.id} />
    );
  }

  // Proxmox VE host card: CPU sparkline + memory bar + guest summary
  if (connection.type === "proxmox") {
    return <ProxmoxCompactPanel nodeStatus={nodeStatus} connection={connection} />;
  }

  // Services watchlist: per-endpoint status rows
  if (connection.type === "services") {
    return <ServicesCompactPanel connection={connection} nodeStatus={nodeStatus} />;
  }

  // Local LLM engine (Strata / vLLM / llama-server): model rows with per-model
  // metadata + a compact engine stats strip from /v1/models. Ollama keeps its
  // VRAM/unload layout below; GPU nodes keep the GPU panel.
  if (
    connection.category === "local-engine" &&
    connection.type !== "openrouter" &&
    connection.type !== "ollama" &&
    nodeStatus.loadedModels
  ) {
    return <EngineCompactPanel nodeStatus={nodeStatus} />;
  }

  // Local LLM cards (local-engine template)
  if (
    (connection.category === "local-engine" || connection.type === "gpu-node") &&
    connection.type !== "openrouter" &&
    nodeStatus.loadedModels
  ) {
    const models = nodeStatus.loadedModels ?? [];
    return (
      <div className="flex flex-col gap-1.5">
        {models.length === 0 && (
          <span className="text-xs text-gray-600">No models loaded</span>
        )}
        {models.map((m) => (
          <div key={m.id} className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <Circle
                size={6}
                className={
                  nodeStatus.status === "online" ? "bg-emerald" : "bg-gray-600"
                }
                fill="currentColor"
              />
              <span className="text-xs text-gray-300 truncate telemetry">{m.id}</span>
              {m.contextLength != null && (
                <span className="text-[9px] px-1 py-0.5 rounded bg-white/[0.05] border border-white/[0.06] text-gray-500 telemetry shrink-0">
                  {formatCtx(m.contextLength)}
                </span>
              )}
              <CopyButton text={m.id} title="Copy model ID" />
            </div>
            {m.sizeVram != null && (
              <div className="flex items-center gap-1.5 shrink-0">
                <span className="text-[10px] telemetry text-cyan/70">
                  {formatBytes(m.sizeVram)}
                </span>
                {connection.type === "ollama" && (
                  <button
                    onClick={() => onUnload(connection.id, m.id)}
                    className="text-[10px] px-1.5 py-0.5 rounded bg-rose/10 text-rose/70 hover:bg-rose/20 transition-colors"
                    title="Unload model to free VRAM"
                  >
                    Unload
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
        {nodeStatus.totalModelsInstalled != null && (
          <span className="text-[10px] text-gray-600 telemetry">
            {nodeStatus.totalModelsInstalled} installed
          </span>
        )}
      </div>
    );
  }

  // OpenRouter card
  if (connection.type === "openrouter" && nodeStatus.credits) {
    const c = nodeStatus.credits;
    const balance = c.balance ?? 0;
    const total = c.totalCredits ?? 0;
    const pct = total > 0 ? Math.min((balance / total) * 100, 100) : 0;

    return (
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="telemetry text-sm font-semibold text-violet">
            {formatUsd(balance)}
          </span>
          <span className="text-[10px] text-gray-600 telemetry">
            of {formatUsd(total)}
          </span>
        </div>
        {/* Credit bar */}
        <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
          <div
            className="h-full rounded-full transition-all duration-500"
            style={{
              width: `${pct}%`,
              background:
                pct > 50
                  ? "linear-gradient(90deg, #A78BFA, #818CF8)"
                  : pct > 20
                    ? "linear-gradient(90deg, #FBBF24, #F59E0B)"
                    : "linear-gradient(90deg, #FB7185, #F43F5E)",
            }}
          />
        </div>
        <div className="flex items-center gap-3 text-[10px] text-gray-500 telemetry">
          {c.usageDaily != null && <span>daily: {formatUsd(c.usageDaily)}</span>}
          {c.usageMonthly != null && <span>monthly: {formatUsd(c.usageMonthly)}</span>}
        </div>
      </div>
    );
  }

  // GPU node card
  if (connection.type === "gpu-node" && nodeStatus.gpus) {
    const gpus = nodeStatus.gpus;
    return (
      <div className="flex flex-col gap-2">
        {gpus.map((gpu) => {
          const vramPct = gpu.vramTotalMb > 0 ? (gpu.vramUsedMb / gpu.vramTotalMb) * 100 : 0;
          return (
            <div key={gpu.index} className="flex flex-col gap-1">
              <div className="flex items-center justify-between">
                <span className="text-[10px] text-gray-400 truncate max-w-[120px]">
                  GPU{gpu.index}: {gpu.name.replace("NVIDIA GeForce ", "")}
                </span>
                <span className="telemetry text-[10px] text-gray-500">
                  {gpu.tempC}°C
                </span>
              </div>
              {/* Compute % bar */}
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] text-gray-600 w-6 telemetry">CPU</span>
                <div className="flex-1 h-1 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${gpu.utilizationPct}%`,
                      background: gpu.utilizationPct > 80 ? "#FB7185" : gpu.utilizationPct > 50 ? "#FBBF24" : "#34D399",
                    }}
                  />
                </div>
                <span className="telemetry text-[9px] text-gray-500 w-8 text-right">
                  {gpu.utilizationPct}%
                </span>
              </div>
              {/* VRAM % bar */}
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] text-gray-600 w-6 telemetry">VRM</span>
                <div className="flex-1 h-1 rounded-full bg-white/[0.06] overflow-hidden">
                  <div
                    className="h-full rounded-full transition-all duration-500"
                    style={{
                      width: `${vramPct}%`,
                      background: vramPct > 85 ? "#FB7185" : vramPct > 60 ? "#FBBF24" : "#22D3EE",
                    }}
                  />
                </div>
                <span className="telemetry text-[9px] text-gray-500 w-12 text-right">
                  {(gpu.vramUsedMb / 1024).toFixed(1)}/{(gpu.vramTotalMb / 1024).toFixed(0)}G
                </span>
              </div>
              {/* Power */}
              <div className="flex items-center gap-2 text-[9px] text-gray-600 telemetry">
                <span>{gpu.powerW}W / {gpu.powerLimitW}W</span>
                {gpu.fanPct > 0 && <span>fan {gpu.fanPct}%</span>}
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  // Agent / Memory / Generic cards
  // Structured summary for agents: version, gateway, platforms, links, last check
  if (connection.type === "hermes" || connection.category === "agent") {
    return <AgentCompactPanel nodeStatus={nodeStatus} connection={connection} />;
  }

  const metrics: [string, React.ReactNode][] = [];
  if (nodeStatus.activeSessions != null) {
    metrics.push(["Sessions", String(nodeStatus.activeSessions)]);
  }
  if (nodeStatus.gatewayStatus) {
    metrics.push(["Gateway", nodeStatus.gatewayStatus]);
  }
  if (nodeStatus.banks) {
    metrics.push(["Banks", nodeStatus.banks.join(", ")]);
  }
  if (nodeStatus.memoryHealth) {
    metrics.push(["Health", nodeStatus.memoryHealth]);
  }

  // Clean fallback for nodes without provider-specific telemetry:
  // host/endpoint, health status, and connectsTo pills (web-ui, tool,
  // custom HTTP services, non-Hindsight memory nodes, etc.)
  let host = connection.baseUrl;
  try {
    host = host.replace(/^https?:\/\//, "");
  } catch {
    // keep raw baseUrl if it can't be parsed
  }
  metrics.push(["Endpoint", host]);
  metrics.push([
    "Health",
    <span
      key="health"
      className={
        nodeStatus.status === "online"
          ? "text-emerald"
          : nodeStatus.status === "degraded"
            ? "text-amber"
            : "text-rose"
      }
    >
      {nodeStatus.status}
      {nodeStatus.httpStatus != null ? ` · HTTP ${nodeStatus.httpStatus}` : ""}
    </span>,
  ]);

  return (
    <div className="flex flex-col gap-0.5">
      {metrics.map(([label, value]) => (
        <div key={label} className="flex items-center justify-between text-[11px]">
          <span className="text-gray-500">{label}</span>
          <span className="telemetry text-gray-300 truncate ml-2">{value}</span>
        </div>
      ))}
      {connection.connectsTo.length > 0 && (
        <div className="flex flex-wrap gap-1 mt-1.5">
          {connection.connectsTo.map((targetId) => (
            <span
              key={targetId}
              className="px-1.5 py-0.5 rounded-full text-[9px] bg-white/[0.05] border border-white/[0.08] text-gray-500"
            >
              → {targetId}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

interface ServiceGridProps {
  onInspect: (connectionId: string) => void;
  onInspectTab?: (
    connectionId: string,
    tab: "overview" | "playground",
  ) => void;
  onEdit?: (connectionId: string) => void;
}

export function ServiceGrid({ onInspect, onInspectTab, onEdit }: ServiceGridProps) {
  const { connections, status, refresh, logActivity, demoMode } = useDashboard();
  const [reorderMode, setReorderMode] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const statusMap = new Map<string, ProviderStatusResult>();
  if (status) {
    for (const node of status.nodes) {
      statusMap.set(node.connectionId, node);
    }
  }

  // Stable callbacks so memoized ServiceCards skip re-renders when an
  // unrelated node's telemetry updates
  const onInspectStable = useCallback(
    (id: string) => onInspect(id),
    [onInspect],
  );
  const onInspectTabStable = useCallback(
    (id: string, tab: "overview" | "playground") =>
      (onInspectTab ?? onInspect)(id, tab),
    [onInspectTab, onInspect],
  );
  const onEditStable = useCallback(
    (id: string) => (onEdit ?? (() => undefined))(id),
    [onEdit],
  );

  const move = useCallback(
    (connectionId: string, dir: -1 | 1) => {
      const ids = connections.map((c) => c.id);
      const idx = ids.indexOf(connectionId);
      const swapWith = idx + dir;
      if (idx < 0 || swapWith < 0 || swapWith >= ids.length) return;
      [ids[idx], ids[swapWith]] = [ids[swapWith], ids[idx]];
      void persistOrder(ids);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [connections],
  );

  const persistOrder = async (ids: string[]) => {
    if (demoMode) {
      // Demo mode has no persistent config — just log the intent
      logActivity({
        category: "system",
        connectionId: null,
        nodeLabel: "Dashboard",
        message: "Card order changed (demo mode, not saved)",
      });
      return;
    }
    try {
      setSaving(true);
      const res = await fetch("/api/cards/order", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ order: ids }),
      });
      if (!res.ok) throw new Error(`Save failed (${res.status})`);
      await refresh();
      logActivity({
        category: "system",
        connectionId: null,
        nodeLabel: "Dashboard",
        message: "Dashboard card order saved",
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch {
      // Keep the current order; user can retry
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {/* Grid toolbar: reorder toggle + save feedback */}
      <div className="flex items-center justify-end gap-2">
        {saved && !reorderMode && (
          <span className="flex items-center gap-1 text-[10px] text-emerald">
            <CheckCheck size={11} /> Order saved
          </span>
        )}
        <button
          onClick={() => setReorderMode((prev) => !prev)}
          disabled={connections.length < 2}
          className={`flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors disabled:opacity-40 ${
            reorderMode
              ? "bg-cyan/10 text-cyan border border-cyan/30"
              : "bg-white/[0.04] text-gray-500 hover:text-gray-300 hover:bg-white/[0.06]"
          }`}
          title="Rearrange dashboard cards"
        >
          <GripVertical size={12} />
          {reorderMode ? "Done Rearranging" : "Rearrange"}
        </button>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
        {connections.map((conn, i) => (
          <ServiceCard
            key={conn.id}
            connection={conn}
            nodeStatus={statusMap.get(conn.id)}
            onInspect={onInspectStable}
            onInspectTab={onInspectTabStable}
            onEdit={onEditStable}
            reorderMode={reorderMode}
            atStart={i === 0}
            atEnd={i === connections.length - 1}
            onMove={move}
          />
        ))}
      </div>
    </div>
  );
}