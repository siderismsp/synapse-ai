"use client";

import { useDashboard } from "./DashboardProvider";
import { Cpu, HardDrive, Cloud, Circle } from "lucide-react";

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

export function OverviewStrip() {
  const { status, demoMode } = useDashboard();

  if (!status) return null;

  const { summary, nodes } = status;

  // Aggregate all services-watchlist endpoint results across nodes
  const serviceStats = { up: 0, total: 0 };
  for (const node of nodes) {
    if (!node.services) continue;
    for (const ep of node.services.endpoints) {
      serviceStats.total += 1;
      if (ep.status !== "red") serviceStats.up += 1;
    }
  }

  // Collect all loaded models across all nodes
  const allModels: { nodeId: string; modelId: string; vram?: number }[] = [];
  for (const node of nodes) {
    if (node.loadedModels) {
      for (const m of node.loadedModels) {
        allModels.push({
          nodeId: node.connectionId,
          modelId: m.id,
          vram: m.sizeVram,
        });
      }
    }
  }

  return (
    <div className="surface-panel px-5 py-3 flex flex-wrap items-center gap-6 text-sm">
      {/* Online nodes */}
      <div className="flex items-center gap-2">
        <Circle
          size={8}
          className={summary.offlineNodes === 0 ? "text-emerald" : "text-amber"}
          fill="currentColor"
        />
        <span className="telemetry text-gray-400">
          <span className="text-emerald font-semibold">{summary.onlineNodes}</span>
          <span className="text-gray-600 mx-1">/</span>
          <span className="text-gray-500">{summary.totalNodes}</span>
          <span className="ml-1.5 text-gray-500">nodes online</span>
        </span>
        {demoMode && (
          <span className="ml-1 text-[10px] uppercase tracking-wider text-violet/60 font-medium">
            demo
          </span>
        )}
      </div>

      {/* Network services watchlist summary */}
      {serviceStats.total > 0 && (
        <>
          <div className="h-4 w-px bg-white/[0.06]" />
          <div className="flex items-center gap-2">
            <Circle
              size={8}
              className={
                serviceStats.up === serviceStats.total
                  ? "text-emerald"
                  : serviceStats.up > 0
                    ? "text-amber"
                    : "text-rose"
              }
              fill="currentColor"
            />
            <span className="telemetry text-gray-400">
              <span className="text-emerald font-semibold">{serviceStats.up}</span>
              <span className="text-gray-600 mx-1">/</span>
              <span className="text-gray-500">{serviceStats.total}</span>
              <span className="ml-1.5 text-gray-500">services online</span>
            </span>
          </div>
        </>
      )}

      {/* Separator */}
      <div className="h-4 w-px bg-white/[0.06]" />

      {/* Loaded models */}
      <div className="flex items-center gap-2">
        <Cpu size={14} className="text-cyan/70" />
        <span className="telemetry text-gray-400">
          <span className="text-cyan font-semibold">{summary.totalLoadedModels}</span>
          <span className="ml-1.5 text-gray-500">models loaded</span>
        </span>
      </div>

      {/* Model chips */}
      {allModels.length > 0 && (
        <div className="flex items-center gap-1.5 flex-wrap">
          {allModels.slice(0, 5).map((m, i) => (
            <span
              key={`${m.nodeId}-${m.modelId}-${i}`}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-white/[0.04] border border-white/[0.06] text-[11px] telemetry text-gray-400"
            >
              <span className="w-1 h-1 rounded-full bg-cyan/60" />
              {m.modelId.length > 20 ? m.modelId.slice(0, 18) + "…" : m.modelId}
              {m.vram != null && (
                <span className="text-gray-600 ml-0.5">{formatBytes(m.vram)}</span>
              )}
            </span>
          ))}
          {allModels.length > 5 && (
            <span className="text-[11px] text-gray-600 telemetry">
              +{allModels.length - 5} more
            </span>
          )}
        </div>
      )}

      {/* Separator */}
      {summary.cloudBalance != null && (
        <>
          <div className="h-4 w-px bg-white/[0.06]" />
          {/* Cloud balance */}
          <div className="flex items-center gap-2">
            <Cloud size={14} className="text-violet/70" />
            <span className="telemetry text-gray-400">
              <span className="text-violet font-semibold">
                {formatUsd(summary.cloudBalance)}
              </span>
              <span className="ml-1.5 text-gray-500">cloud balance</span>
            </span>
          </div>
        </>
      )}

      {/* VRAM total */}
      {summary.totalVramBytes > 0 && (
        <>
          <div className="h-4 w-px bg-white/[0.06]" />
          <div className="flex items-center gap-2">
            <HardDrive size={14} className="text-cyan/70" />
            <span className="telemetry text-gray-400">
              <span className="text-cyan font-semibold">
                {formatBytes(summary.totalVramBytes)}
              </span>
              <span className="ml-1.5 text-gray-500">VRAM in use</span>
            </span>
          </div>
        </>
      )}
    </div>
  );
}