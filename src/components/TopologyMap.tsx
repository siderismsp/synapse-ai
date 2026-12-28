"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  BaseEdge,
  Handle,
  Position,
  useEdgesState,
  type Node,
  type Edge,
  type NodeProps,
  type EdgeProps,
  type OnConnect,
  type ConnectionLineComponentProps,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import { useDashboard } from "./DashboardProvider";
import type { MaskedConnection } from "@/lib/types";
import {
  ChevronDown,
  ChevronUp,
  Network,
  Pencil,
  LayoutGrid,
  Save,
  Check,
} from "lucide-react";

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
  server: "#FBBF24",
  services: "#38BDF8",
  generic: "#94A3B8",
};

const STATUS_COLORS: Record<string, string> = {
  online: "#34D399",
  degraded: "#FBBF24",
  offline: "#FB7185",
};

const NODE_W = 170;
const NODE_H = 44;
const GRID = 20;

// --- Custom node card ---

type SynapseNodeData = {
  label: string;
  category: string;
  status: string;
};

function SynapseNode({ data, selected }: NodeProps) {
  const d = data as unknown as SynapseNodeData;
  const color = CATEGORY_COLORS[d.category] ?? "#94A3B8";
  const statusColor = STATUS_COLORS[d.status] ?? "#FB7185";
  return (
    <div
      style={{
        width: NODE_W,
        height: NODE_H,
        background: "#11141D",
        border: `1px solid ${color}`,
        opacity: selected ? 1 : undefined,
        outline: selected ? `1px solid ${color}` : "none",
        borderRadius: 7,
        display: "flex",
        alignItems: "center",
        gap: 8,
        padding: "0 10px",
        boxShadow: selected ? `0 0 12px ${color}44` : "none",
      }}
    >
      <Handle
        type="target"
        position={Position.Left}
        id="left"
        className="synapse-flow-handle"
      />
      <Handle
        type="source"
        position={Position.Right}
        id="right"
        className="synapse-flow-handle"
      />
      <span
        className={d.status === "online" ? "led-pulse" : ""}
        style={{
          width: 7,
          height: 7,
          borderRadius: "50%",
          background: statusColor,
          flexShrink: 0,
        }}
      />
      <div className="flex flex-col min-w-0">
        <span
          style={{
            color: "#E2E8F0",
            fontSize: 11,
            fontWeight: 500,
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
          }}
        >
          {d.label}
        </span>
        <span style={{ color: "#64748B", fontSize: 9 }}>{d.category}</span>
      </div>
    </div>
  );
}

const nodeTypes = { synapse: SynapseNode };

// --- Custom edge: smooth bezier, animated cyan dot when live ---

type SynapseEdgeData = { active: boolean };

/** Edge type bound for React Flow generics (data payload typed) */
type SynapseEdge = Edge<SynapseEdgeData>;

function SynapseEdge({
  id,
  sourceX,
  sourceY,
  targetX,
  targetY,
  data,
  selected,
}: EdgeProps) {
  const d = (data ?? {}) as SynapseEdgeData;
  const path = useMemo(() => {
    const midX = sourceX + (targetX - sourceX) / 2;
    return `M ${sourceX} ${sourceY} C ${midX} ${sourceY}, ${midX} ${targetY}, ${targetX} ${targetY}`;
  }, [sourceX, sourceY, targetX, targetY]);

  const stroke = selected
    ? "#FB7185"
    : d.active
      ? "rgba(34, 211, 238, 0.45)"
      : "rgba(129, 140, 248, 0.3)";

  return (
    <>
      <BaseEdge
        id={id}
        path={path}
        style={{ stroke, strokeWidth: selected ? 1.8 : 1.5 }}
      />
      {d.active && !selected && (
        <circle r={2.5} fill="#22D3EE">
          <animateMotion path={path} dur="3s" repeatCount="indefinite" />
        </circle>
      )}
    </>
  );
}

const edgeTypes = { synapse: SynapseEdge };

function SynapseConnectionLine({ fromX, fromY, toX, toY }: ConnectionLineComponentProps) {
  const midX = fromX + (toX - fromX) / 2;
  return (
    <path
      fill="none"
      stroke="#22D3EE"
      strokeOpacity={0.5}
      strokeWidth={1.5}
      strokeDasharray="4 3"
      d={`M ${fromX} ${fromY} C ${midX} ${fromY}, ${midX} ${toY}, ${toX} ${toY}`}
    />
  );
}

// --- Editor canvas ---

function TopologyEditor({
  connections,
  editMode,
  onNodeClick,
  onEditChange,
}: {
  connections: MaskedConnection[];
  editMode: boolean;
  onNodeClick: (connectionId: string) => void;
  onEditChange: (entering: boolean) => void;
}) {
  const { status, refresh, logActivity } = useDashboard();
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<SynapseEdge>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);

  const onConnect: OnConnect = useCallback(
    (params) => {
      if (!params.source || !params.target || params.source === params.target) return;
      setEdges((prev) => {
        const id = `${params.source}->${params.target}`;
        if (prev.some((e) => e.id === id)) return prev;
        return [
          ...prev,
          {
            id,
            source: params.source!,
            target: params.target!,
            sourceHandle: "right",
            targetHandle: "left",
            type: "synapse",
            data: { active: false },
          },
        ];
      });
    },
    [setEdges],
  );

  const removeEdge = useCallback(
    (edgeId: string) => {
      setEdges((prev) => prev.filter((e) => e.id !== edgeId));
    },
    [setEdges],
  );

  // Keyboard: Delete/Backspace removes selected edges
  useEffect(() => {
    if (!editMode) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Delete" && e.key !== "Backspace") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      setEdges((prev) => {
        const next = prev.filter((e) => !e.selected);
        return next.length === prev.length ? prev : next;
      });
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [editMode, setEdges]);

  // Sync nodes from connections + live status; keep drag positions while editing
  useEffect(() => {
    const statusMap = new Map(
      (status?.nodes ?? []).map((n) => [n.connectionId, n.status]),
    );
    setNodes((prev) => {
      const prevMap = new Map(prev.map((n) => [n.id, n]));
      return connections.map((conn, i) => ({
        id: conn.id,
        type: "synapse",
        position:
          conn.position ??
          prevMap.get(conn.id)?.position ?? {
            x: 60 + i * (NODE_W + 90),
            y: 80 + (i % 2) * 50,
          },
        data: {
          label: conn.name,
          category: conn.category,
          status: statusMap.get(conn.id) ?? "offline",
        } satisfies SynapseNodeData,
        draggable: editMode,
        selectable: true,
      }));
    });
  }, [connections, status, editMode, setNodes]);

  // Persist dragged positions into local node state on drag stop
  const onNodeDragStop = useCallback(
    (_: unknown, node: Node) => {
      setNodes((prev) =>
        prev.map((n) => (n.id === node.id ? { ...n, position: node.position } : n)),
      );
    },
    [setNodes],
  );

  // Sync edges from connectsTo; keep locally-drawn (unsaved) edges
  useEffect(() => {
    const ids = new Set(connections.map((c) => c.id));
    setEdges((prev) => {
      const fresh: SynapseEdge[] = [];
      for (const conn of connections) {
        for (const target of conn.connectsTo) {
          if (ids.has(target)) {
            fresh.push({
              id: `${conn.id}->${target}`,
              source: conn.id,
              target,
              sourceHandle: "right",
              targetHandle: "left",
              type: "synapse",
              data: { active: false },
            });
          }
        }
      }
      const freshIds = new Set(fresh.map((e) => e.id));
      // Keep prev edges (locally-drawn, unsaved) whose endpoints still exist;
      // drop edges pointing at deleted connections.
      const kept = prev.filter(
        (e) => ids.has(e.source) && ids.has(e.target) && !freshIds.has(e.id),
      );
      const merged = new Map(kept.map((e) => [e.id, e]));
      for (const e of fresh) merged.set(e.id, e);
      return [...merged.values()];
    });
  }, [connections, setEdges]);

  // Live edge animation state follows endpoint health
  useEffect(() => {
    if (!status) return;
    const statusMap = new Map(
      status.nodes.map((n) => [n.connectionId, n.status]),
    );
    setEdges((prev) =>
      prev.map((e) => {
        const active =
          (e.data as SynapseEdgeData | undefined)?.active ?? false;
        const saved = active; // saved edges animate when both endpoints online
        if (!saved) return e;
        const bothOnline =
          statusMap.get(e.source) === "online" && statusMap.get(e.target) === "online";
        const cur = e.data as SynapseEdgeData | undefined;
        if (cur?.active === bothOnline) return e;
        return { ...e, data: { active: bothOnline } };
      }),
    );
  }, [status, setEdges]);

  const handleAutoLayout = () => {
    setNodes((prev) =>
      prev.map((n, i) => ({
        ...n,
        position: { x: 60 + i * (NODE_W + 90), y: 80 + (i % 2) * 50 },
      })),
    );
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const positions: Record<string, { x: number; y: number }> = {};
      for (const n of nodes) {
        positions[n.id] = { x: Math.round(n.position.x), y: Math.round(n.position.y) };
      }
      const connectsTo: Record<string, string[]> = {};
      for (const conn of connections) connectsTo[conn.id] = [];
      for (const e of edges) {
        if (connectsTo[e.source] && !connectsTo[e.source].includes(e.target)) {
          connectsTo[e.source].push(e.target);
        }
      }
      const res = await fetch("/api/topology", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ positions, connectsTo }),
      });
      if (!res.ok) throw new Error(`Save failed (${res.status})`);
      // Refresh the stack so the new positions/edges persist across reloads
      await refresh();
      logActivity({
        category: "system",
        connectionId: null,
        nodeLabel: "Topology",
        message: "Topology layout saved",
      });
      setSaved(true);
      setTimeout(() => setSaved(false), 1500);
    } catch {
      // non-critical; user can retry
    } finally {
      setSaving(false);
    }
  };

  void onEditChange;

  return (
    <div className="relative w-full h-full">
      {editMode && (
        <div className="absolute top-2 right-2 z-10 flex items-center gap-1.5">
          <button
            onClick={handleAutoLayout}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#11141D]/90 border border-white/[0.1] text-[10px] text-gray-400 hover:text-gray-200 transition-colors"
            title="Auto-arrange nodes"
          >
            <LayoutGrid size={11} />
            Auto-Layout
          </button>
          <button
            onClick={handleSave}
            disabled={saving}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-cyan/15 border border-cyan/25 text-[10px] text-cyan hover:bg-cyan/25 transition-colors disabled:opacity-50"
            title="Save topology layout"
          >
            {saved ? <Check size={11} /> : <Save size={11} />}
            {saved ? "Saved" : saving ? "Saving…" : "Save"}
          </button>
        </div>
      )}

      <ReactFlow
        nodes={nodes}
        edges={edges}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onConnect={onConnect}
        onNodeClick={(_, node) => onNodeClick(node.id)}
        onEdgeClick={(_, edge) => {
          if (editMode) removeEdge(edge.id);
        }}
        onNodeDragStop={onNodeDragStop}
        connectionLineComponent={SynapseConnectionLine}
        fitView
        fitViewOptions={{ padding: 0.25 }}
        nodesDraggable={editMode}
        nodesConnectable={editMode}
        elementsSelectable={editMode}
        edgesFocusable={editMode}
        snapToGrid={editMode}
        snapGrid={[GRID, GRID]}
        deleteKeyCode={null}
        zoomOnScroll={false}
        zoomOnDoubleClick={false}
        minZoom={0.4}
        maxZoom={1.6}
        proOptions={{ hideAttribution: true }}
      >
        <Background
          variant={BackgroundVariant.Dots}
          gap={GRID}
          size={1}
          color="rgba(255,255,255,0.07)"
        />
      </ReactFlow>
    </div>
  );
}

export function TopologyMap({ onNodeClick }: TopologyMapProps) {
  const { status, connections } = useDashboard();
  const [collapsed, setCollapsed] = useState(false);
  const [editMode, setEditMode] = useState(false);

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

  if (!status || connections.length === 0) return null;

  const onlineCount = status.nodes.filter((n) => n.status === "online").length;
  const totalCount = status.nodes.length;

  // Collapsed: thin header bar (the editor canvas stays unmounted so it
  // consumes zero CPU while collapsed)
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

  return (
    <div className="surface-panel px-3 py-2">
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
          {editMode && (
            <span className="text-[9px] text-cyan/70 uppercase tracking-wider hidden sm:inline">
              drag nodes · drag handles to link · click edge to remove
            </span>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button
            onClick={() => setEditMode((p) => !p)}
            className={`p-1 rounded transition-colors ${
              editMode
                ? "text-cyan bg-cyan/10"
                : "text-gray-500 hover:text-gray-300 hover:bg-white/[0.06]"
            }`}
            title={editMode ? "Exit edit mode" : "Edit topology layout"}
          >
            <Pencil size={13} />
          </button>
          <button
            onClick={toggleCollapsed}
            className="p-1 rounded hover:bg-white/[0.06] text-gray-500 hover:text-gray-300 transition-colors"
            title="Collapse topology map"
          >
            <ChevronUp size={14} />
          </button>
        </div>
      </div>

      <div className={`h-[200px] lg:h-[280px] rounded-lg overflow-hidden ${editMode ? "topology-editing" : ""}`}>
        <TopologyEditor
          connections={connections}
          editMode={editMode}
          onNodeClick={onNodeClick}
          onEditChange={setEditMode}
        />
      </div>
    </div>
  );
}