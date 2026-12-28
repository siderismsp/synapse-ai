"use client";

import { useState, useEffect } from "react";
import type { HindsightBankStats } from "@/app/api/hindsight/[id]/stats/route";

// Composition colors — indigo/violet family to match the constellation
export const COMPOSITION_COLORS = {
  world: "#7c6cf0",
  experience: "#a78bfa",
  observation: "#f07152",
} as const;

export const LINK_TYPE_COLORS: Record<string, string> = {
  semantic: "#7c6cf0",
  temporal: "#22d3ee",
  entity: "#f07152",
  caused_by: "#fbbf24",
};

/** Fetch bank stats with a cancelled-safe effect */
export function useHindsightStats(
  connectionId: string | undefined,
): { stats: HindsightBankStats | null; loading: boolean } {
  const [stats, setStats] = useState<HindsightBankStats | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!connectionId) return;
    let cancelled = false;
    setLoading(true);
    fetch(`/api/hindsight/${connectionId}/stats`)
      .then(async (res) => {
        const data: HindsightBankStats = await res.json();
        if (!cancelled && res.ok && !data.error) setStats(data);
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [connectionId]);

  return { stats, loading };
}

/** Slim segmented composition bar (World / Experience / Observations) */
export function CompositionBar({
  nodesByFactType,
  compact = false,
}: {
  nodesByFactType: HindsightBankStats["nodesByFactType"];
  compact?: boolean;
}) {
  const total =
    nodesByFactType.world + nodesByFactType.experience + nodesByFactType.observation;
  if (total === 0) return null;

  const segments = [
    { key: "world", label: "World", value: nodesByFactType.world },
    { key: "experience", label: "Experience", value: nodesByFactType.experience },
    { key: "observation", label: "Observations", value: nodesByFactType.observation },
  ] as const;

  return (
    <div className="flex flex-col gap-1">
      <div className="flex h-1.5 w-full overflow-hidden rounded-full bg-white/[0.04]">
        {segments.map((s) =>
          s.value > 0 ? (
            <div
              key={s.key}
              title={`${s.label}: ${s.value.toLocaleString()}`}
              style={{
                width: `${(s.value / total) * 100}%`,
                background: COMPOSITION_COLORS[s.key],
              }}
            />
          ) : null,
        )}
      </div>
      {!compact && (
        <div className="flex gap-3 text-[9px] text-gray-500">
          {segments.map((s) => (
            <span key={s.key} className="flex items-center gap-1">
              <span
                className="w-1.5 h-1.5 rounded-full"
                style={{ background: COMPOSITION_COLORS[s.key] }}
              />
              {s.label}
              <span className="telemetry text-gray-400">
                {s.value.toLocaleString()}
              </span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

/** Compact KPI trio for the dashboard card */
export function HindsightCardKpis({ stats }: { stats: HindsightBankStats }) {
  const kpis = [
    { label: "memories", value: stats.totalNodes },
    { label: "docs", value: stats.totalDocuments },
    { label: "links", value: stats.totalLinks },
  ];
  return (
    <div className="flex items-center gap-3">
      {kpis.map((k) => (
        <div key={k.label} className="flex items-baseline gap-1">
          <span className="telemetry text-xs font-semibold text-gray-200">
            {k.value >= 1000
              ? `${(k.value / 1000).toFixed(1)}k`
              : k.value.toLocaleString()}
          </span>
          <span className="text-[9px] uppercase tracking-wider text-gray-600">
            {k.label}
          </span>
        </div>
      ))}
    </div>
  );
}