"use client";

import { useState, useEffect } from "react";
import type { CardMetricsConfig, CardMetricStat, CardStatFormat } from "@/lib/types";
import type { ProbeField } from "@/app/api/probe/route";
import { Plus, Trash2, Radar } from "lucide-react";

export interface CardMetricStatDraft extends CardMetricStat {
  key: string;
}

const STAT_FORMATS: { value: CardStatFormat; label: string }[] = [
  { value: "auto", label: "Auto" },
  { value: "ms", label: "ms" },
  { value: "percent", label: "%" },
  { value: "bytes", label: "Bytes" },
  { value: "mb", label: "MB" },
  { value: "gb", label: "GB" },
  { value: "duration", label: "Duration" },
];

/** Render a sample value compactly for dropdown option text */
function sampleText(sample: unknown): string {
  if (typeof sample === "number") {
    return Number.isInteger(sample) ? String(sample) : String(Math.round(sample * 100) / 100);
  }
  if (typeof sample === "boolean") return sample ? "true" : "false";
  if (typeof sample === "string") {
    return sample.length > 18 ? `${sample.slice(0, 17)}…` : sample;
  }
  return "";
}

let statKeyCounter = 0;
export function newStatDraft(path: string, label: string): CardMetricStatDraft {
  return { key: `stat-${++statKeyCounter}`, path, label, format: "auto" };
}

/** Strip draft keys before persisting */
export function draftsToStats(drafts: CardMetricStatDraft[]): CardMetricStat[] {
  return drafts.map(({ path, label, format }) => ({ path, label, format }));
}

interface CardMetricPickerProps {
  fields: ProbeField[];
  value: CardMetricsConfig;
  onChange: (next: CardMetricsConfig) => void;
}

/**
 * Card Metric Picker: 3 fixed slots fed by a successful /api/probe result.
 *  1. Primary sparkline — one number field (optional; defaults to latency)
 *  2. Stat strip — up to 4 scalar fields with editable label + format
 *  3. List / pills — one array field (optional)
 */
export function CardMetricPicker({ fields, value, onChange }: CardMetricPickerProps) {
  const numberFields = fields.filter((f) => f.type === "number");
  const scalarFields = fields.filter((f) => f.type !== "array");
  const arrayFields = fields.filter((f) => f.type === "array");

  const [stats, setStats] = useState<CardMetricStatDraft[]>(() =>
    (value.stats ?? []).map((s) => newStatDraft(s.path, s.label)),
  );

  useEffect(() => {
    onChange({ ...value, stats: draftsToStats(stats) });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stats]);

  const usedPaths = new Set(stats.map((s) => s.path));
  const availableScalars = scalarFields.filter((f) => !usedPaths.has(f.path));

  const addStat = () => {
    const next = availableScalars[0];
    if (!next || stats.length >= 4) return;
    setStats((prev) => [...prev, newStatDraft(next.path, next.suggestedLabel)]);
  };

  const selectCls =
    "w-full px-2 py-1.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-xs text-gray-200 focus:outline-none focus:border-cyan/40 telemetry";

  return (
    <div className="flex flex-col gap-3 p-3 rounded-lg border border-white/[0.06] bg-white/[0.02]">
      {/* Slot 1: primary sparkline */}
      <div className="flex flex-col gap-1">
        <span className="text-[10px] uppercase tracking-wider text-gray-500">
          Primary Sparkline <span className="text-gray-600 normal-case">(optional — defaults to latency)</span>
        </span>
        <select
          value={value.sparklinePath ?? ""}
          title={value.sparklinePath ?? "endpoint latency"}
          onChange={(e) =>
            onChange({ ...value, sparklinePath: e.target.value || null })
          }
          className={selectCls}
        >
          <option value="">Endpoint Latency</option>
          {numberFields.map((f) => (
            <option key={f.path} value={f.path} title={f.path}>
              {f.suggestedLabel} ({f.path})
              {typeof f.sample === "number" ? ` — e.g. ${sampleText(f.sample)}` : ""}
            </option>
          ))}
        </select>
      </div>

      {/* Slot 2: stat strip */}
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center justify-between">
          <span className="text-[10px] uppercase tracking-wider text-gray-500">
            Stat Strip <span className="text-gray-600 normal-case">(up to 4)</span>
          </span>
          <button
            type="button"
            onClick={addStat}
            disabled={stats.length >= 4 || availableScalars.length === 0}
            className="flex items-center gap-1 text-[10px] text-cyan hover:text-cyan/80 disabled:opacity-40 transition-colors"
          >
            <Plus size={10} />
            Add stat
          </button>
        </div>
        {stats.map((stat) => (
          <div key={stat.key} className="flex items-center gap-1.5">
            <select
              value={stat.path}
              title={stat.path}
              onChange={(e) =>
                setStats((prev) =>
                  prev.map((s) =>
                    s.key === stat.key
                      ? {
                          ...s,
                          path: e.target.value,
                          label:
                            fields.find((f) => f.path === e.target.value)
                              ?.suggestedLabel ?? s.label,
                        }
                      : s,
                  ),
                )
              }
              className={`${selectCls} flex-1`}
            >
              {scalarFields.map((f) => (
                <option key={f.path} value={f.path} title={f.path}>
                  {f.suggestedLabel} ({f.path})
                  {typeof f.sample !== "object" ? ` — e.g. ${sampleText(f.sample)}` : ""}
                </option>
              ))}
            </select>
            <input
              type="text"
              value={stat.label}
              onChange={(e) =>
                setStats((prev) =>
                  prev.map((s) => (s.key === stat.key ? { ...s, label: e.target.value } : s)),
                )
              }
              placeholder="Label"
              className="w-24 px-2 py-1.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-xs text-gray-200 placeholder-gray-600 focus:outline-none focus:border-cyan/40"
            />
            <select
              value={stat.format}
              onChange={(e) =>
                setStats((prev) =>
                  prev.map((s) =>
                    s.key === stat.key
                      ? { ...s, format: e.target.value as CardStatFormat }
                      : s,
                  ),
                )
              }
              className="px-1.5 py-1.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-xs text-gray-300 focus:outline-none focus:border-cyan/40"
            >
              {STAT_FORMATS.map((f) => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => setStats((prev) => prev.filter((s) => s.key !== stat.key))}
              className="p-1 rounded text-gray-600 hover:text-rose transition-colors"
              title="Remove stat"
            >
              <Trash2 size={11} />
            </button>
          </div>
        ))}
        {stats.length === 0 && (
          <span className="text-[10px] text-gray-600">No stats selected.</span>
        )}
      </div>

      {/* Slot 3: list / pills */}
      <div className="flex flex-col gap-1">
        <span className="text-[10px] uppercase tracking-wider text-gray-500">
          List / Pills <span className="text-gray-600 normal-case">(optional)</span>
        </span>
        <select
          value={value.listPath ?? ""}
          title={value.listPath ?? ""}
          onChange={(e) =>
            onChange({ ...value, listPath: e.target.value || null })
          }
          className={selectCls}
        >
          <option value="">None</option>
          {arrayFields.map((f) => (
            <option key={f.path} value={f.path}>
              {f.suggestedLabel} ({f.path})
              {f.displayKey ? ` — key: ${f.displayKey}` : ""}
            </option>
          ))}
        </select>
      </div>
    </div>
  );
}

/** Compact status pill for probe results */
export function ProbeStatusNote({
  probing,
  ok,
  latencyMs,
  error,
  fieldCount,
}: {
  probing: boolean;
  ok: boolean;
  latencyMs: number | null;
  error: string | null;
  fieldCount: number;
}) {
  if (probing) {
    return (
      <span className="text-[10px] text-cyan telemetry flex items-center gap-1">
        <Radar size={10} className="animate-pulse" /> Probing endpoint…
      </span>
    );
  }
  if (error) {
    return <span className="text-[10px] text-rose telemetry">{error}</span>;
  }
  if (ok) {
    return (
      <span className="text-[10px] text-emerald telemetry">
        Reachable in {latencyMs}ms · {fieldCount} fields found
      </span>
    );
  }
  return null;
}