"use client";

import { useMemo, useId } from "react";

interface SparklineProps {
  data: number[];
  width?: number;
  height?: number;
  color?: string;
}

export function Sparkline({
  data,
  width = 120,
  height = 32,
  color = "#22D3EE",
}: SparklineProps) {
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
  }, [data, width, height]);

  if (data.length < 2) {
    return (
      <svg width={width} height={height} className="opacity-30">
        <line
          x1={0}
          y1={height / 2}
          x2={width}
          y2={height / 2}
          stroke="rgba(255,255,255,0.1)"
          strokeWidth={1}
        />
      </svg>
    );
  }

  const gradientId = useId();

  return (
    <svg
      width={width}
      height={height}
      className="block"
      style={{ overflow: "visible" }}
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
      />
      <path d={path.fill} fill={`url(#${gradientId})`} />
      <path
        d={path.line}
        fill="none"
        stroke={color}
        strokeWidth={1.5}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Latest value dot (inset so it isn't clipped at the right edge) */}
      {data.length > 1 && (() => {
        const dataMin = Math.min(...data);
        const dataMax = Math.max(...data);
        const dataRange = dataMax - dataMin;
        const pad = dataRange === 0 ? Math.max(dataMax * 0.1, 2) : dataRange * 0.15;
        const min = dataMin - pad;
        const max = dataMax + pad;
        const range = max - min || 1;
        const lastVal = data[data.length - 1];
        const y = height - ((lastVal - min) / range) * (height - 4) - 2;
        return <circle cx={width - 3} cy={y} r={2.5} fill={color} />;
      })()}
    </svg>
  );
}