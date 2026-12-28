"use client";

import { useState, useEffect, useMemo, useRef } from "react";
import { Loader2, AlertCircle } from "lucide-react";
import type {
  HindsightTimeseriesResponse,
  TimeseriesBucket,
} from "@/app/api/hindsight/[id]/timeseries/route";
import { COMPOSITION_COLORS } from "./HindsightStats";

const PERIODS = ["1h", "12h", "1d", "7d", "30d", "90d"] as const;
const TIME_FIELDS = [
  { value: "created_at", label: "Ingested" },
  { value: "mentioned_at", label: "Mentioned" },
  { value: "occurred_at", label: "Occurred" },
] as const;

const SERIES = [
  { key: "world", label: "World", color: COMPOSITION_COLORS.world },
  { key: "experience", label: "Experience", color: COMPOSITION_COLORS.experience },
  { key: "observation", label: "Observations", color: COMPOSITION_COLORS.observation },
] as const;

type SeriesKey = (typeof SERIES)[number]["key"];

export function HindsightActivity({ connectionId }: { connectionId: string }) {
  const [period, setPeriod] = useState<string>("7d");
  const [timeField, setTimeField] = useState<string>("created_at");
  const [runningTotal, setRunningTotal] = useState(false);
  const [data, setData] = useState<HindsightTimeseriesResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    fetch(
      `/api/hindsight/${connectionId}/timeseries?period=${period}&time_field=${timeField}`,
    )
      .then(async (res) => {
        const d: HindsightTimeseriesResponse = await res.json();
        if (cancelled) return;
        if (!res.ok || d.error) {
          setError(d.error ?? `Request failed (${res.status})`);
          setData(null);
        } else {
          setData(d);
        }
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : "Fetch failed");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [connectionId, period, timeField]);

  // Apply running total if enabled
  const buckets = useMemo(() => {
    if (!data) return [];
    if (!runningTotal) return data.buckets;
    const running: Record<SeriesKey, number> = {
      world: 0,
      experience: 0,
      observation: 0,
    };
    return data.buckets.map((b) => {
      running.world += b.world;
      running.experience += b.experience;
      running.observation += b.observation;
      return { ...b, ...running };
    });
  }, [data, runningTotal]);

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 size={16} className="animate-spin text-indigo" />
      </div>
    );
  }
  if (error || !data || buckets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center gap-2 h-64 text-center px-4">
        <AlertCircle size={16} className="text-rose" />
        <span className="text-xs text-rose break-all">{error ?? "No timeseries data"}</span>
      </div>
    );
  }

  return <ActivityChart
    buckets={buckets}
    period={period}
    onPeriodChange={setPeriod}
    timeField={timeField}
    onTimeFieldChange={setTimeField}
    runningTotal={runningTotal}
    onRunningTotalChange={setRunningTotal}
    hoverIdx={hoverIdx}
    onHoverIdxChange={setHoverIdx}
    svgRef={svgRef}
  />;
}

function ActivityChart({
  buckets,
  period,
  onPeriodChange,
  timeField,
  onTimeFieldChange,
  runningTotal,
  onRunningTotalChange,
  hoverIdx,
  onHoverIdxChange,
  svgRef,
}: {
  buckets: TimeseriesBucket[];
  period: string;
  onPeriodChange: (p: string) => void;
  timeField: string;
  onTimeFieldChange: (tf: string) => void;
  runningTotal: boolean;
  onRunningTotalChange: (v: boolean) => void;
  hoverIdx: number | null;
  onHoverIdxChange: (i: number | null) => void;
  svgRef: React.RefObject<SVGSVGElement | null>;
}) {
  const W = 560;
  const H = 200;
  const PAD = { top: 12, right: 8, bottom: 22, left: 34 };
  const plotW = W - PAD.left - PAD.right;
  const plotH = H - PAD.top - PAD.bottom;

  const maxVal = Math.max(1, ...buckets.map((b) => b.world + b.experience + b.observation));

  const x = (i: number) =>
    PAD.left + (buckets.length === 1 ? plotW / 2 : (i / (buckets.length - 1)) * plotW);
  const y = (v: number) => PAD.top + plotH - (v / maxVal) * plotH;

  // Stacked series: observation at bottom, then experience, then world
  const stackOrder: SeriesKey[] = ["observation", "experience", "world"];
  const baselines = useMemo(() => {
    const base: number[] = new Array(buckets.length).fill(0);
    const layers: Record<SeriesKey, Array<[number, number]>> = {
      world: [],
      experience: [],
      observation: [],
    };
    for (let i = 0; i < buckets.length; i++) {
      for (const key of stackOrder) {
        const v = buckets[i][key];
        const y0 = base[i];
        const y1 = base[i] + v;
        layers[key].push([x(i), y(y0)], [x(i), y(y1)]);
        base[i] = y1;
      }
    }
    return layers;
  }, [buckets]);

  const smoothPath = (pts: Array<[number, number]>): string => {
    // Convert stacked corner points into top/bottom polylines then smooth
    const n = pts.length / 2;
    const top: Array<[number, number]> = [];
    const bottom: Array<[number, number]> = [];
    for (let i = 0; i < n; i++) {
      top.push(pts[i * 2]);
      bottom.push(pts[i * 2 + 1]);
    }
    bottom.reverse();
    const all = [...top, ...bottom];
    return catmullRomPath(all) + " Z";
  };

  const handleMove = (e: React.MouseEvent<SVGSVGElement>) => {
    const rect = svgRef.current?.getBoundingClientRect();
    if (!rect) return;
    const px = ((e.clientX - rect.left) / rect.width) * W;
    const i = Math.round(((px - PAD.left) / plotW) * (buckets.length - 1));
    onHoverIdxChange(Math.max(0, Math.min(buckets.length - 1, i)));
  };

  const hoverBucket = hoverIdx !== null ? buckets[hoverIdx] : null;
  const hoverTotal = hoverBucket
    ? hoverBucket.world + hoverBucket.experience + hoverBucket.observation
    : 0;

  const yTicks = [0, maxVal / 2, maxVal];

  return (
    <div className="flex flex-col gap-3">
      {/* Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1">
          {TIME_FIELDS.map((tf) => (
            <button
              key={tf.value}
              onClick={() => onTimeFieldChange(tf.value)}
              className={`px-2 py-1 rounded text-[10px] font-medium transition-colors ${
                timeField === tf.value
                  ? "bg-indigo/15 text-indigo"
                  : "text-gray-500 hover:text-gray-300 hover:bg-white/[0.04]"
              }`}
            >
              {tf.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          {PERIODS.map((p) => (
            <button
              key={p}
              onClick={() => onPeriodChange(p)}
              className={`px-2 py-1 rounded text-[10px] telemetry transition-colors ${
                period === p
                  ? "bg-white/[0.08] text-gray-200"
                  : "text-gray-500 hover:text-gray-300 hover:bg-white/[0.04]"
              }`}
            >
              {p}
            </button>
          ))}
          <button
            onClick={() => onRunningTotalChange(!runningTotal)}
            className={`ml-1 px-2 py-1 rounded text-[10px] transition-colors ${
              runningTotal
                ? "bg-indigo/15 text-indigo"
                : "text-gray-500 hover:text-gray-300 hover:bg-white/[0.04]"
            }`}
            title="Show cumulative totals"
          >
            Running total
          </button>
        </div>
      </div>

      {/* Chart */}
      <div className="relative">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="w-full"
          onMouseMove={handleMove}
          onMouseLeave={() => onHoverIdxChange(null)}
        >
          <defs>
            {SERIES.map((s) => (
              <linearGradient key={s.key} id={`hact-${s.key}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={s.color} stopOpacity="0.55" />
                <stop offset="100%" stopColor={s.color} stopOpacity="0.18" />
              </linearGradient>
            ))}
          </defs>

          {/* Gridlines + y labels */}
          {yTicks.map((t, i) => (
            <g key={i}>
              <line
                x1={PAD.left}
                y1={y(t)}
                x2={W - PAD.right}
                y2={y(t)}
                stroke="rgba(255,255,255,0.05)"
                strokeWidth="1"
              />
              <text
                x={PAD.left - 6}
                y={y(t) + 3}
                textAnchor="end"
                className="fill-gray-600"
                fontSize="8"
                fontFamily="var(--font-geist-mono), monospace"
              >
                {Math.round(t).toLocaleString()}
              </text>
            </g>
          ))}

          {/* Stacked smooth areas */}
          {SERIES.map((s) => (
            <path
              key={s.key}
              d={smoothPath(stackOrder.includes(s.key) ? baselines[s.key] : [])}
              fill={`url(#hact-${s.key})`}
              stroke={s.color}
              strokeWidth="1"
              strokeOpacity="0.7"
            />
          ))}

          {/* Hover crosshair */}
          {hoverIdx !== null && (
            <line
              x1={x(hoverIdx)}
              y1={PAD.top}
              x2={x(hoverIdx)}
              y2={PAD.top + plotH}
              stroke="rgba(96,165,250,0.35)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
          )}

          {/* X labels (first/mid/last) */}
          {[0, Math.floor(buckets.length / 2), buckets.length - 1]
            .filter((v, i, a) => a.indexOf(v) === i)
            .map((i) => (
              <text
                key={i}
                x={x(i)}
                y={H - 6}
                textAnchor="middle"
                className="fill-gray-600"
                fontSize="8"
                fontFamily="var(--font-geist-mono), monospace"
              >
                {formatBucketTime(buckets[i].time, period)}
              </text>
            ))}
        </svg>

        {/* Hover tooltip */}
        {hoverBucket && (
          <div className="absolute top-0 right-0 surface-panel-elevated px-3 py-2 pointer-events-none">
            <div className="telemetry text-[10px] text-gray-400 mb-1">
              {formatBucketTime(hoverBucket.time, period)} ·{" "}
              <span className="text-gray-200">{hoverTotal.toLocaleString()}</span>
            </div>
            {SERIES.map((s) => (
              <div key={s.key} className="flex items-center gap-1.5 text-[10px]">
                <span
                  className="w-1.5 h-1.5 rounded-full"
                  style={{ background: s.color }}
                />
                <span className="text-gray-500">{s.label}</span>
                <span className="telemetry text-gray-300 ml-auto pl-3">
                  {hoverBucket[s.key].toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Legend */}
      <div className="flex gap-4 text-[10px] text-gray-500">
        {SERIES.map((s) => (
          <span key={s.key} className="flex items-center gap-1.5">
            <span
              className="w-2 h-2 rounded-sm"
              style={{ background: s.color }}
            />
            {s.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Smooth closed path through stacked corner points via Catmull-Rom */
function catmullRomPath(pts: Array<[number, number]>): string {
  if (pts.length < 3) {
    return pts.length === 0
      ? ""
      : `M ${pts.map((p) => p.join(" ")).join(" L ")} L ${pts[pts.length - 1].join(" ")}`;
  }
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[Math.min(pts.length - 1, i + 2)];
    const c1x = p1[0] + (p2[0] - p0[0]) / 6;
    const c1y = p1[1] + (p2[1] - p0[1]) / 6;
    const c2x = p2[0] - (p3[0] - p1[0]) / 6;
    const c2y = p2[1] - (p3[1] - p1[1]) / 6;
    d += ` C ${c1x} ${c1y}, ${c2x} ${c2y}, ${p2[0]} ${p2[1]}`;
  }
  return d;
}

function formatBucketTime(iso: string, period: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  if (period === "1h" || period === "12h") {
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  }
  return d.toLocaleDateString([], { month: "short", day: "numeric" });
}