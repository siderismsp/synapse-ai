"use client";

import { useHindsightStats, CompositionBar, LINK_TYPE_COLORS } from "./HindsightStats";
import { Loader2 } from "lucide-react";

/** KPI cards + composition & link-type breakdowns for the drawer Overview */
export function HindsightStatsPanel({ connectionId }: { connectionId: string }) {
  const { stats, loading } = useHindsightStats(connectionId);

  if (loading && !stats) {
    return (
      <div className="flex items-center justify-center py-10">
        <Loader2 size={16} className="animate-spin text-indigo" />
      </div>
    );
  }
  if (!stats) return null;

  const kpis = [
    { label: "Memories", value: stats.totalNodes },
    { label: "Documents", value: stats.totalDocuments },
    { label: "Links", value: stats.totalLinks },
    { label: "Observations", value: stats.totalObservations },
  ];

  const factTotal =
    stats.nodesByFactType.world +
    stats.nodesByFactType.experience +
    stats.nodesByFactType.observation;

  const linkEntries = Object.entries(stats.linksByLinkType).sort(
    (a, b) => b[1] - a[1],
  );
  const linkTotal = linkEntries.reduce((sum, [, v]) => sum + v, 0);

  const fmt = (n: number) =>
    n >= 1000 ? `${(n / 1000).toFixed(1)}k` : n.toLocaleString();

  return (
    <div className="flex flex-col gap-5">
      {/* KPI cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
        {kpis.map((k) => (
          <div
            key={k.label}
            className="surface-panel-elevated px-3.5 py-3 flex flex-col gap-0.5"
          >
            <span className="telemetry text-lg font-semibold text-gray-100">
              {fmt(k.value)}
            </span>
            <span className="text-[10px] uppercase tracking-wider text-gray-500">
              {k.label}
            </span>
          </div>
        ))}
      </div>

      {/* Memory composition */}
      <div className="flex flex-col gap-2">
        <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
          Memory Composition
        </h3>
        <CompositionBar nodesByFactType={stats.nodesByFactType} />
        {factTotal > 0 && (
          <div className="grid grid-cols-3 gap-2 text-[10px]">
            {(
              [
                ["World", stats.nodesByFactType.world],
                ["Experience", stats.nodesByFactType.experience],
                ["Observations", stats.nodesByFactType.observation],
              ] as const
            ).map(([label, v]) => (
              <div key={label} className="text-gray-500">
                {label}
                <div className="telemetry text-gray-300">
                  {v.toLocaleString()}
                  <span className="text-gray-600 ml-1">
                    ({((v / factTotal) * 100).toFixed(0)}%)
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Link types */}
      {linkEntries.length > 0 && (
        <div className="flex flex-col gap-2">
          <h3 className="text-xs font-semibold text-gray-400 uppercase tracking-wider">
            Link Types
          </h3>
          <div className="flex flex-col gap-1.5">
            {linkEntries.map(([type, count]) => (
              <div key={type} className="flex items-center gap-2.5">
                <span className="w-20 text-[10px] text-gray-500 capitalize shrink-0">
                  {type.replace("_", " ")}
                </span>
                <div className="flex-1 h-1.5 rounded-full bg-white/[0.04] overflow-hidden">
                  <div
                    className="h-full rounded-full"
                    style={{
                      width: `${(count / linkTotal) * 100}%`,
                      background: LINK_TYPE_COLORS[type] ?? "#7c6cf0",
                    }}
                  />
                </div>
                <span className="telemetry text-[10px] text-gray-400 w-20 text-right shrink-0">
                  {count.toLocaleString()}
                  <span className="text-gray-600">
                    {" "}
                    ({((count / linkTotal) * 100).toFixed(0)}%)
                  </span>
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Last activity */}
      {(stats.lastMemoryWriteAt || stats.lastConsolidatedAt) && (
        <div className="telemetry text-[10px] text-gray-600 flex flex-col gap-0.5">
          {stats.lastMemoryWriteAt && (
            <span>
              Last write: {new Date(stats.lastMemoryWriteAt).toLocaleString()}
            </span>
          )}
          {stats.lastConsolidatedAt && (
            <span>
              Last consolidated: {new Date(stats.lastConsolidatedAt).toLocaleString()}
            </span>
          )}
        </div>
      )}
    </div>
  );
}