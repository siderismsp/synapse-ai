"use client";

import { useMemo, useId } from "react";

interface SparklineProps {
  data: number[];
  /** Rendered CSS color; the SVG itself stretches to full width */
  color?: string;
  /** Rendered height in px (width always spans the container) */
  height?: number;
}

/**
 * Full-width responsive sparkline. The SVG uses a fixed logical width with
 * preserveAspectRatio="none" so it spans 100% of the card while strokes stay
 * crisp (non-scaling-stroke). With fewer than 2 samples a faint flat baseline
 * is drawn so the block never collapses.
 */
export function Sparkline({ data, color = "#22D3EE", height = 32 }: SparklineProps) {
  const width = 300; // logical units; stretched to container width
  const gradientId = useId();

  const path = useMemo(() => {
    if (data.length < 2) return { line: "", fill: "" };

    const dataMin = Math.min(...data);
    const dataMax = Math.max(...data);
    const dataRange = dataMax - dataMin;

    // Add 15% padding to Y-axis so flat/2-point series don't spike to edges.
    // When range is 0 (flat line), center it vertically.
    const pad = dataRange === 0 ? Math.max(dataMax * 0.1, 2) : dataRange * 0.15;
    const min = dataMin - pad;
    const max = dataMax + pad;
    const range = max - min || 1;

    const stepX = width / (data.length - 1);
    const drawHeight = height - 4;

    const points = data.map((val, i) => {
      const x = i * stepX;
      const y = height - ((val - min) / range) * drawHeight - 2;
      return { x, y };
    });

    const line = points
      .map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)},${p.y.toFixed(1)}`)
      .join(" ");

    const fill = `${line} L${width},${height} L0,${height} Z`;
    return { line, fill };
  }, [data, height]);

  if (data.length < 2) {
    return (
      <svg
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="none"
        className="w-full block"
        style={{ height }}
        role="img"
        aria-label="No data yet"
      >
        <line
          x1={0}
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="rgba(255,255,255,0.08)"
          strokeWidth={1}
          vectorEffect="non-scaling-stroke"
        />
      </svg>
    );
  }

  // Latest value dot (inset so it isn't clipped at the right edge)
  const dataMin = Math.min(...data);
  const dataMax = Math.max(...data);
  const dataRange = dataMax - dataMin;
  const pad = dataRange === 0 ? Math.max(dataMax * 0.1, 2) : dataRange * 0.15;
  const min = dataMin - pad;
  const max = dataMax + pad;
  const range = max - min || 1;
  const lastVal = data[data.length - 1];
  const dotY = height - ((lastVal - min) / range) * (height - 4) - 2;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className="w-full block"
      style={{ height }}
      role="img"
      aria-label="Metric trend"
    >
      <defs>
        <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={color} stopOpacity={0.25} />
          <stop offset="100%" stopColor={color} stopOpacity={0.02} />
        </linearGradient>
      </defs>
      {/* Subtle baseline so the series reads even with few samples */}
      <line
        x1={0}
        y1={height - 2}
        x2={width}
        y2={height - 2}
        stroke="rgba(255,255,255,0.08)"
        strokeWidth={1}
        vectorEffect="non-scaling-stroke"
      />
      <path d={path.fill} fill={`url(#${gradientId})`} />
      <path
        d={path.line}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
        vectorEffect="non-scaling-stroke"
      />
      <circle cx={width - 4} cy={dotY} r={2.5} fill={color} />
    </svg>
  );
}