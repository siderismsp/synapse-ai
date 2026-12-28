"use client";

import { useState, useEffect, useMemo } from "react";
import { useDashboard } from "./DashboardProvider";
import type { MaskedConnection } from "@/lib/types";
import { ChevronDown, ChevronUp, Network } from "lucide-react";

const COLLAPSE_KEY = "synapse-topology-collapsed";

interface TopologyMapProps {
  onNodeClick: (connectionId: string) => void;
}

const CATEGORY_COLORS: Record<string, string> = {
  "local-engine": "#22D3EE",
  "cloud-router": "#A78BFA",
  agent: "#818CF8",
  memory: "#818CF8",
  gpu: "#34D399",
  generic: "#94A3B8",
};

const STATUS_COLORS: Record<string, string> = {
  online: "#34D399",
  degraded: "#FBBF24",
  offline: "#FB7185",
};

interface NodeLayout {
  id: string;
  x: number;
  y: number;
  label: string;
  category: string;
  status: string;
}

export function TopologyMap({ onNodeClick }: TopologyMapProps) {
  const { status, connections } = useDashboard();
  const [collapsed, setCollapsed] = useState(false);

  // Load collapse state from localStorage
  useEffect(() => {
    try {
      const stored = localStorage.getItem(COLLAPSE_KEY);
      if (stored === "true") setCollapsed(true);
    } catch {
      // non-critical
    }
  }, []);

  const toggleCollapsed = () => {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(COLLAPSE_KEY, String(next));
      } catch {
        // non-critical
      }
      return next;
    });
  };

  const { nodeLayouts, edges, nodeMap } = useMemo(() => {
    if (!status || connections.length === 0) {
      return { nodeLayouts: [], edges: [], nodeMap: new Map() };
    }

    const categories = ["agent", "local-engine", "cloud-router", "memory", "gpu", "generic"];
    const nodesByCategory: Record<string, MaskedConnection[]> = {};
    for (const cat of categories) {
      nodesByCategory[cat] = connections.filter((c) => c.category === cat);
    }

    const activeCategories = categories.filter((cat) => nodesByCategory[cat].length > 0);
    const svgWidth = 900;
    const svgHeight = 160;
    // Total node count sets the column pitch so nodes never overlap when a
    // category holds multiple nodes (e.g. 2 agents).
    const totalNodes = Math.max(activeCategories.reduce((sum, cat) => sum + nodesByCategory[cat].length, 0), 1);
    const colWidth = svgWidth / totalNodes;
    const layouts: NodeLayout[] = [];

    const statusMap = new Map<string, string>();
    for (const node of status.nodes) {
      statusMap.set(node.connectionId, node.status);
    }

    let colIndex = 0;
    for (const cat of activeCategories) {
      const catNodes = nodesByCategory[cat];
      catNodes.forEach((conn, idx) => {
        const yCenter = svgHeight / 2;
        const spacing = 60;
        const startY = yCenter - ((catNodes.length - 1) * spacing) / 2;
        layouts.push({
          id: conn.id,
          x: colIndex * colWidth + colWidth / 2,
          y: startY + idx * spacing,
          label: conn.name,
          category: conn.category,
          status: statusMap.get(conn.id) ?? "offline",
        });
      });
      colIndex += catNodes.length;
    }

    const edgeList: { from: string; to: string; active: boolean }[] = [];
    for (const conn of connections) {
      for (const targetId of conn.connectsTo) {
        const fromStatus = statusMap.get(conn.id) ?? "offline";
        const toStatus = statusMap.get(targetId) ?? "offline";
        edgeList.push({
          from: conn.id,
          to: targetId,
          active: fromStatus === "online" && toStatus === "online",
        });
      }
    }

    return {
      nodeLayouts: layouts,
      edges: edgeList,
      nodeMap: new Map(layouts.map((n) => [n.id, n])),
    };
  }, [status, connections]);

  if (!status || connections.length === 0) return null;

  const onlineCount = status.nodes.filter((n) => n.status === "online").length;
  const totalCount = status.nodes.length;

  // Collapsed: thin header bar
  if (collapsed) {
    return (
      <div className="surface-panel px-4 py-2.5 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Network size={14} className="text-cyan/60" />
          <span className="text-xs font-medium text-gray-400">Topology</span>
          <span className="telemetry text-[10px] text-gray-600">
            {onlineCount}/{totalCount} online
          </span>
        </div>
        <button
          onClick={toggleCollapsed}
          className="p-1 rounded hover:bg-white/[0.06] text-gray-500 hover:text-gray-300 transition-colors"
          title="Expand topology map"
        >
          <ChevronDown size={14} />
        </button>
      </div>
    );
  }

  // Expanded: compact SVG
  return (
    <div className="surface-panel px-3 py-2 overflow-x-auto custom-scroll">
      {/* Header bar */}
      <div className="flex items-center justify-between mb-1">
        <div className="flex items-center gap-2">
          <Network size={13} className="text-cyan/60" />
          <span className="text-[11px] font-medium text-gray-500 uppercase tracking-wider">
            Topology
          </span>
          <span className="telemetry text-[10px] text-gray-600">
            {onlineCount}/{totalCount} online
          </span>
        </div>
        <button
          onClick={toggleCollapsed}
          className="p-1 rounded hover:bg-white/[0.06] text-gray-500 hover:text-gray-300 transition-colors"
          title="Collapse topology map"
        >
          <ChevronUp size={14} />
        </button>
      </div>

      <svg
        viewBox="0 0 900 160"
        className="w-full min-w-[600px]"
        style={{ height: "140px" }}
      >
        {/* Edges */}
        {edges.map((edge, i) => {
          const from = nodeMap.get(edge.from);
          const to = nodeMap.get(edge.to);
          if (!from || !to) return null;
          return (
            <line
              key={`edge-${i}`}
              x1={from.x}
              y1={from.y}
              x2={to.x}
              y2={to.y}
              stroke={edge.active ? "rgba(34, 211, 238, 0.3)" : "rgba(255,255,255,0.06)"}
              strokeWidth={1.5}
              className={edge.active ? "link-animated" : "link-static"}
            />
          );
        })}

        {/* Nodes */}
        {nodeLayouts.map((node) => {
          const color = CATEGORY_COLORS[node.category] ?? "#94A3B8";
          const statusColor = STATUS_COLORS[node.status] ?? "#FB7185";
          return (
            <g
              key={node.id}
              className="cursor-pointer"
              onClick={() => onNodeClick(node.id)}
            >
              <rect
                x={node.x - 85}
                y={node.y - 18}
                width={170}
                height={36}
                rx={7}
                fill="#11141D"
                stroke={color}
                strokeWidth={1}
                strokeOpacity={0.3}
              />
              <circle
                cx={node.x - 73}
                cy={node.y}
                r={3.5}
                fill={statusColor}
                className={node.status === "online" ? "led-pulse" : ""}
              />
              <text
                x={node.x - 61}
                y={node.y + 1}
                fill="#E2E8F0"
                fontSize={10}
                fontFamily="var(--font-geist-sans)"
                dominantBaseline="middle"
              >
                {node.label.length > 22
                  ? node.label.slice(0, 20) + "…"
                  : node.label}
              </text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}