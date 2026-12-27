"use client";

import { useMemo } from "react";
import { useDashboard } from "./DashboardProvider";
import { Zap, Thermometer, Gauge, Cpu } from "lucide-react";

function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const gb = bytes / (1024 ** 3);
  if (gb >= 1) return `${gb.toFixed(1)} GB`;
  const mb = bytes / (1024 ** 2);
  return `${mb.toFixed(0)} MB`;
}

export function LiveTelemetry() {
  const { status } = useDashboard();

  const metrics = useMemo(() => {
    if (!status) return null;

    let totalGpuLoadPct = 0;
    let gpuCount = 0;
    let totalVramUsed = 0;
    let totalVramAvailable = 0;
    let peakTempC = 0;
    let totalPowerW = 0;
    let decodeSpeed: number | undefined;

    for (const node of status.nodes) {
      // GPU metrics
      if (node.gpus) {
        for (const gpu of node.gpus) {
          totalGpuLoadPct += gpu.utilizationPct;
          gpuCount++;
          totalVramUsed += gpu.vramUsedMb * 1024 * 1024;
          totalVramAvailable += gpu.vramTotalMb * 1024 * 1024;
          peakTempC = Math.max(peakTempC, gpu.tempC);
          totalPowerW += gpu.powerW;
        }
      }
    }

    const avgGpuLoad = gpuCount > 0 ? totalGpuLoadPct / gpuCount : 0;

    // Ollama/model VRAM (non-GPU-node sources)
    for (const node of status.nodes) {
      if (node.loadedModels) {
        for (const m of node.loadedModels) {
          if (m.sizeVram) {
            totalVramUsed += m.sizeVram;
          }
        }
      }
    }

    return {
      avgGpuLoad: gpuCount > 0 ? avgGpuLoad : null,
      gpuCount,
      totalVramUsed: totalVramUsed > 0 ? totalVramUsed : null,
      totalVramAvailable: totalVramAvailable > 0 ? totalVramAvailable : null,
      peakTempC: peakTempC > 0 ? peakTempC : null,
      totalPowerW: totalPowerW > 0 ? totalPowerW : null,
      decodeSpeed,
    };
  }, [status]);

  if (!metrics) return null;

  const hasGpu = metrics.gpuCount > 0;
  const hasVram = metrics.totalVramUsed != null;
  const hasTemp = metrics.peakTempC != null;
  const hasPower = metrics.totalPowerW != null;

  if (!hasGpu && !hasVram) return null;

  const vramPct =
    metrics.totalVramUsed != null && metrics.totalVramAvailable != null
      ? (metrics.totalVramUsed / metrics.totalVramAvailable) * 100
      : 0;

  return (
    <div className="surface-panel p-3 flex flex-col gap-3 h-full">
      <div className="flex items-center gap-2">
        <Gauge size={13} className="text-emerald/60" />
        <span className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">
          Live Telemetry
        </span>
      </div>

      <div className="flex flex-col gap-2.5 flex-1">
        {/* GPU Load */}
        {hasGpu && metrics.avgGpuLoad != null && (
          <TelemetryRow
            icon={<Zap size={12} className="text-amber/70" />}
            label="GPU Load"
            value={`${metrics.avgGpuLoad.toFixed(0)}%`}
            sub={`${metrics.gpuCount} GPU${metrics.gpuCount > 1 ? "s" : ""}`}
          />
        )}

        {/* VRAM */}
        {hasVram && (
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Cpu size={12} className="text-cyan/70" />
                <span className="text-[11px] text-gray-500">VRAM</span>
              </div>
              <span className="telemetry text-[11px] text-gray-300">
                {formatBytes(metrics.totalVramUsed!)}
                {metrics.totalVramAvailable != null && (
                  <span className="text-gray-600">
                    {" / "}{formatBytes(metrics.totalVramAvailable)}
                  </span>
                )}
              </span>
            </div>
            {metrics.totalVramAvailable != null && (
              <div className="h-1.5 rounded-full bg-white/[0.06] overflow-hidden">
                <div
                  className="h-full rounded-full transition-all duration-500"
                  style={{
                    width: `${Math.min(vramPct, 100)}%`,
                    background:
                      vramPct > 85
                        ? "linear-gradient(90deg, #FB7185, #F43F5E)"
                        : vramPct > 60
                          ? "linear-gradient(90deg, #FBBF24, #F59E0B)"
                          : "linear-gradient(90deg, #22D3EE, #06B6D4)",
                  }}
                />
              </div>
            )}
          </div>
        )}

        {/* Peak Temp */}
        {hasTemp && (
          <TelemetryRow
            icon={<Thermometer size={12} className="text-rose/70" />}
            label="Peak Temp"
            value={`${metrics.peakTempC}°C`}
            sub={
              metrics.peakTempC! > 80
                ? "high"
                : metrics.peakTempC! > 65
                  ? "warm"
                  : "normal"
            }
          />
        )}

        {/* Total Power */}
        {hasPower && (
          <TelemetryRow
            icon={<Zap size={12} className="text-violet/70" />}
            label="Power Draw"
            value={`${metrics.totalPowerW!.toFixed(0)}W`}
          />
        )}
      </div>
    </div>
  );
}

function TelemetryRow({
  icon,
  label,
  value,
  sub,
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  sub?: string;
}) {
  return (
    <div className="flex items-center justify-between">
      <div className="flex items-center gap-1.5">
        {icon}
        <span className="text-[11px] text-gray-500">{label}</span>
      </div>
      <div className="flex items-center gap-1.5">
        <span className="telemetry text-[11px] text-gray-300">{value}</span>
        {sub && <span className="text-[9px] text-gray-600">{sub}</span>}
      </div>
    </div>
  );
}