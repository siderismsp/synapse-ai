"use client";

import { useState, useEffect, useMemo, useCallback, useRef } from "react";
import { ServiceIcon } from "./ServiceIcon";
import {
  ReactFlow,
  Background,
  BackgroundVariant,
  BaseEdge,
  ConnectionMode,
  EdgeLabelRenderer,
  Handle,
  Position,
  useEdgesState,
  useReactFlow,
  ReactFlowProvider,
  getSmoothStepPath,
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
  Waves,
  Minus,
} from "lucide-react";

const COLLAPSE_KEY = "synapse-topology-collapsed";
const POSITION_KEY = "synapse-topology-positions";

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

type NodePositionMap = Record<string, { x: number; y: number }>;

function loadStoredPositions(): NodePositionMap {
  try {
    const raw = localStorage.getItem(POSITION_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object") return parsed as NodePositionMap;
  } catch {
    // non-critical
  }
  return {};
}

function autoPosition(i: number): { x: number; y: number } {
  return { x: 60 + i * (NODE_W + 90), y: 80 + (i % 2) * 50 };
}

// --- Custom node card ---

type SynapseNodeData = {
  label: string;
  category: string;
  status: string;
  /** Optional explicit icon (URL or dashboard-icons slug) */
  icon?: string | null;
  /** Provider type for smart brand defaults */
  providerType?: string;
  /** Candidate http(s) URLs for the auto-favicon proxy */
  faviconUrls?: Array<string | null | undefined>;
};

const HANDLE_POSITIONS = [
  { id: "top", position: Position.Top },
  { id: "right", position: Position.Right },
  { id: "bottom", position: Position.Bottom },
  { id: "left", position: Position.Left },
] as const;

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
        transition: "none",
      }}
    >
      {/* 4-sided connection anchors — loose connection mode picks any side */}
      {HANDLE_POSITIONS.map((h) => (
        <Handle
          key={h.id}
          type="source"
          position={h.position}
          id={h.id}
          className="synapse-flow-handle"
        />
      ))}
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
      <ServiceIcon
        size={20}
        category={d.category}
        providerType={d.providerType}
        icon={d.icon}
        faviconUrls={d.faviconUrls}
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

// Defined at module scope so React Flow never remounts nodes on re-render
const nodeTypes = { synapse: SynapseNode };

// --- Custom edge: smoothstep, animated cyan dot when live ---

type SynapseEdgeData = { active: boolean; interactionWidth?: number };

/** Edge type bound for React Flow generics (data payload typed) */
type SynapseEdge = Edge<SynapseEdgeData>;

/** Module-level edge remover set by the editor so the edge's × button can
 *  delete itself without prop drilling through custom edge components */
let removeEdgeById: ((id: string) => void) | null = null;

/** Module-level edge style mode: flowing = animated dots, solid = static */
let edgeStyleMode: "flowing" | "solid" = "flowing";

/** Module-level flag set while the topology editor is in edit mode, so edge
 *  hover styling and the wide hit target only apply there */
let edgeInteractive = false;

function SynapseEdge({
  id,
  sourceX,
  sourceY,
  sourcePosition,
  targetX,
  targetY,
  targetPosition,
  data,
  selected,
}: EdgeProps) {
  const d = (data ?? {}) as SynapseEdgeData;
  // active = both endpoints online; false = dim the line
  const dimmed = !d.active;
  const [path, labelX, labelY] = getSmoothStepPath({
    sourceX,
    sourceY,
    sourcePosition,
    targetX,
    targetY,
    targetPosition,
    borderRadius: 12,
  });

  const stroke = selected
    ? "#FB7185"
    : d.active
      ? "rgba(34, 211, 238, 0.45)"
      : dimmed
        ? "rgba(129, 140, 248, 0.12)"
        : "rgba(129, 140, 248, 0.3)";

  return (
    <>
      {/* Wide invisible hit target so edges are easy to click in edit mode */}
      {edgeInteractive && (
        <path
          d={path}
          fill="none"
          stroke="transparent"
          strokeWidth={20}
          className="cursor-pointer synapse-edge-hit"
          pointerEvents="stroke"
        />
      )}
      <BaseEdge
        id={id}
        path={path}
        className={`synapse-flow-edge${edgeInteractive ? " synapse-edge-editable" : ""}`}
        style={{ stroke, strokeWidth: selected ? 1.8 : 1.5 }}
      />
      {edgeStyleMode === "flowing" && d.active && !selected && (
        <circle r={2.5} fill="#22D3EE">
          <animateMotion path={path} dur="3s" repeatCount="indefinite" />
        </circle>
      )}
      {selected && (
        <EdgeLabelRenderer>
          <button
            className="nodrag nopan absolute flex items-center justify-center w-4 h-4 rounded-full bg-[#090B10] border border-rose/50 text-rose text-[9px] leading-none hover:bg-rose/20"
            style={{
              transform: `translate(-50%, -50%) translate(${labelX}px, ${labelY}px)`,
              pointerEvents: "all",
            }}
            title="Remove edge"
            onClick={(e) => {
              e.stopPropagation();
              removeEdgeById?.(id);
            }}
          >
            ×
          </button>
        </EdgeLabelRenderer>
      )}
    </>
  );
}

// Defined at module scope so React Flow never remounts edges on re-render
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

// --- Auto-pick the nearest side handles from relative node positions ---

const SIDE_OFFSETS: Record<string, { dx: number; dy: number }> = {
  top: { dx: 0, dy: -NODE_H / 2 },
  bottom: { dx: 0, dy: NODE_H / 2 },
  left: { dx: -NODE_W / 2, dy: 0 },
  right: { dx: NODE_W / 2, dy: 0 },
};

function nearestHandles(
  source: { x: number; y: number },
  target: { x: number; y: number },
): { sourceHandle: string; targetHandle: string } {
  const cx = source.x + NODE_W / 2;
  const cy = source.y + NODE_H / 2;
  const tx = target.x + NODE_W / 2;
  const ty = target.y + NODE_H / 2;
  let bestSource = "right";
  let bestTarget = "left";
  let bestDist = Infinity;
  for (const [sh, so] of Object.entries(SIDE_OFFSETS)) {
    for (const [th, to] of Object.entries(SIDE_OFFSETS)) {
      const ax = cx + so.dx;
      const ay = cy + so.dy;
      const bx = tx + to.dx;
      const by = ty + to.dy;
      const dist = (ax - bx) ** 2 + (ay - by) ** 2;
      if (dist < bestDist) {
        bestDist = dist;
        bestSource = sh;
        bestTarget = th;
      }
    }
  }
  return { sourceHandle: bestSource, targetHandle: bestTarget };
}

// --- Editor canvas ---

const EDGE_KEY = "synapse-topology-edges";
const EDGE_STYLE_KEY = "synapse-topology-edge-style";

type StoredEdge = {
  id: string;
  source: string;
  target: string;
  sourceHandle: string | null;
  targetHandle: string | null;
};

function loadStoredEdgeStyle(): "flowing" | "solid" {
  try {
    return localStorage.getItem(EDGE_STYLE_KEY) === "solid" ? "solid" : "flowing";
  } catch {
    return "flowing";
  }
}

function loadStoredEdges(): StoredEdge[] | null {
  try {
    const raw = localStorage.getItem(EDGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (Array.isArray(parsed)) return parsed as StoredEdge[];
  } catch {
    // non-critical
  }
  return null;
}

function storeEdges(edges: Edge[]) {
  try {
    const stored: StoredEdge[] = edges.map((e) => ({
      id: e.id,
      source: e.source,
      target: e.target,
      sourceHandle: (e.sourceHandle as string | null) ?? null,
      targetHandle: (e.targetHandle as string | null) ?? null,
    }));
    localStorage.setItem(EDGE_KEY, JSON.stringify(stored));
  } catch {
    // non-critical
  }
}

/** Drop edges whose endpoints no longer exist */
function pruneEdges(edges: SynapseEdge[], ids: Set<string>): SynapseEdge[] {
  return edges.filter((e) => ids.has(e.source) && ids.has(e.target));
}

function TopologyEditor({
  connections,
  editMode,
  onNodeClick,
}: {
  connections: MaskedConnection[];
  editMode: boolean;
  onNodeClick: (connectionId: string) => void;
}) {
  const { status, refresh, logActivity } = useDashboard();
  const { fitView } = useReactFlow();
  const [nodes, setNodes] = useState<Node[]>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<SynapseEdge>([]);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const didFitRef = useRef(false);
  const prevEditModeRef = useRef(editMode);
  const wrapperRef = useRef<HTMLDivElement>(null);
  /** Edge ids the user has deleted this session — blocks re-seeding */
  const deletedEdgeIdsRef = useRef<Set<string>>(new Set());
  const [edgeStyle, setEdgeStyle] = useState<"flowing" | "solid">(
    loadStoredEdgeStyle,
  );

  // Feed the module-level edge style/interactivity flags used by SynapseEdge
  useEffect(() => {
    edgeStyleMode = edgeStyle;
  }, [edgeStyle]);
  useEffect(() => {
    edgeInteractive = editMode;
    return () => {
      edgeInteractive = false;
    };
  }, [editMode]);

  const toggleEdgeStyle = useCallback(() => {
    setEdgeStyle((prev) => {
      const next = prev === "flowing" ? "solid" : "flowing";
      edgeStyleMode = next;
      try {
        localStorage.setItem(EDGE_STYLE_KEY, next);
      } catch {
        // non-critical
      }
      return next;
    });
  }, []);

  /** Fit options that always allow zooming out far enough to fit all nodes */
  const fitOpts = useMemo(
    () => ({ padding: 0.18, minZoom: 0.2, maxZoom: 1, duration: 150 }),
    [],
  );

  // One-time fitView on first mount with nodes present
  useEffect(() => {
    if (didFitRef.current || nodes.length === 0) return;
    didFitRef.current = true;
    fitView({ ...fitOpts, duration: 0 });
  }, [nodes, fitView, fitOpts]);

  // Re-fit after exiting edit mode so the layout scales into the compact view.
  // Small delay lets the new (smaller) container height apply first.
  useEffect(() => {
    if (prevEditModeRef.current && !editMode && nodes.length > 0) {
      setTimeout(() => fitView(fitOpts), 50);
    }
    prevEditModeRef.current = editMode;
  }, [editMode, nodes, fitView, fitOpts]);

  // Re-fit whenever the container resizes outside edit mode (height
  // transition settling) so React Flow measures the final container, not
  // the stale edit-mode height.
  useEffect(() => {
    if (editMode) return;
    const el = wrapperRef.current;
    if (!el || nodes.length === 0) return;
    let raf = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => fitView(fitOpts));
    });
    observer.observe(el);
    return () => {
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, [editMode, nodes, fitView, fitOpts]);

  const onConnect: OnConnect = useCallback(
    (params) => {
      if (!params.source || !params.target || params.source === params.target) return;
      setEdges((prev) => {
        // Loose mode: any side may connect to any side, multiple links allowed —
        // only skip an identical duplicate (same endpoints AND same handles)
        const id = `${params.source}->${params.target}`;
        const duplicate = prev.some(
          (e) =>
            e.source === params.source &&
            e.target === params.target &&
            ((e.sourceHandle ?? null) === (params.sourceHandle ?? null)) &&
            ((e.targetHandle ?? null) === (params.targetHandle ?? null)),
        );
        if (duplicate) return prev;
        const next = [
          ...prev,
          {
            id,
            source: params.source!,
            target: params.target!,
            sourceHandle: params.sourceHandle ?? null,
            targetHandle: params.targetHandle ?? null,
            type: "synapse" as const,
            data: { active: false },
          },
        ];
        return next;
      });
    },
    [setEdges],
  );

  const removeEdge = useCallback(
    (edgeId: string) => {
      // Record the deletion so seeding/re-render effects never re-add it
      deletedEdgeIdsRef.current.add(edgeId);
      setEdges((prev) => prev.filter((e) => e.id !== edgeId));
    },
    [setEdges],
  );

  // Wire the edge × button to this editor instance
  useEffect(() => {
    removeEdgeById = (edgeId: string) => {
      deletedEdgeIdsRef.current.add(edgeId);
      setEdges((prev) => prev.filter((e) => e.id !== edgeId));
    };
    return () => {
      removeEdgeById = null;
    };
  }, [setEdges]);

  // Edge list changes: persist deletions/additions and clean up orphaned
  // endpoints whenever connections change
  const prevEdgeIdsRef = useRef<Set<string>>(new Set());
  const connectionIdsRef = useRef<Set<string>>(new Set());
  connectionIdsRef.current = new Set(connections.map((c) => c.id));
  useEffect(() => {
    const prevIds = prevEdgeIdsRef.current;
    const nextIds = new Set(edges.map((e) => e.id));
    // Record user-deleted ids so no effect can re-add them
    for (const id of prevIds) {
      if (!nextIds.has(id)) deletedEdgeIdsRef.current.add(id);
    }
    const removed = prevIds.size !== nextIds.size && [...prevIds].some((id) => !nextIds.has(id));
    prevEdgeIdsRef.current = nextIds;
    const ids = connectionIdsRef.current;
    const pruned = pruneEdges(edges, ids);
    if (pruned.length !== edges.length) {
      setEdges(pruned);
      return;
    }
    if (removed || edges.length !== prevIds.size) storeEdges(edges);
  }, [edges, setEdges]);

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

  // Sync nodes from connections + live status.
  // Existing nodes keep their position unconditionally — saved positions are
  // read from localStorage exactly ONCE on mount (positionsRef), so telemetry
  // polls and edit-mode toggles can never snap a node back to a stale layout.
  // Only brand-new node IDs get initial coordinates.
  const positionsRef = useRef<NodePositionMap>(loadStoredPositions());
  const draggingRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const statusMap = new Map(
      (status?.nodes ?? []).map((n) => [n.connectionId, n.status]),
    );
    setNodes((prev) => {
      const prevMap = new Map(prev.map((n) => [n.id, n]));
      const dragging = draggingRef.current;
      const stored = positionsRef.current;
      return connections.map((conn, i) => {
        const prevNode = prevMap.get(conn.id);
        // Never fight the drag: keep the live node object mid-drag
        if (prevNode && dragging.has(conn.id)) return prevNode;
        const data: SynapseNodeData = {
          label: conn.name,
          category: conn.category,
          status: statusMap.get(conn.id) ?? "offline",
          icon: conn.icon ?? null,
          providerType: conn.type,
          faviconUrls: [conn.webUiUrl, conn.baseUrl],
        };
        if (prevNode) {
          // Existing node: preserve position unconditionally, merge data only.
          const unchanged =
            JSON.stringify(prevNode.data) === JSON.stringify(data) &&
            prevNode.draggable === editMode;
          if (unchanged) return prevNode;
          return { ...prevNode, data, draggable: editMode };
        }
        // Brand-new node: saved position (mount snapshot) > default layout
        return {
          id: conn.id,
          type: "synapse",
          position: stored[conn.id] ?? autoPosition(i),
          data,
          draggable: editMode,
          selectable: true,
        };
      });
    });
  }, [connections, status, editMode, setNodes]);

  // Track in-flight drags so poll-driven syncs never remount dragged nodes
  const onNodeDragStart = useCallback((_: unknown, node: Node) => {
    draggingRef.current.add(node.id);
  }, []);

  // Persist dragged positions on drag stop (state + in-memory ref +
  // localStorage). Draft positions live here until Save / Reset Layout.
  const onNodeDragStop = useCallback(
    (_: unknown, node: Node) => {
      draggingRef.current.delete(node.id);
      const rounded = { x: Math.round(node.position.x), y: Math.round(node.position.y) };
      setNodes((prev) =>
        prev.map((n) => (n.id === node.id ? { ...n, position: node.position } : n)),
      );
      positionsRef.current[node.id] = rounded;
      try {
        localStorage.setItem(POSITION_KEY, JSON.stringify(positionsRef.current));
      } catch {
        // non-critical
      }
    },
    [setNodes],
  );

  // Edge list resolution: server (GET /api/topology) first, then localStorage,
  // and only seed defaults from connections[].connectsTo when the user has
  // NEVER saved an edge list (undefined — an intentionally empty [] is kept).
  const edgesResolvedRef = useRef(false);
  useEffect(() => {
    if (edgesResolvedRef.current) return;
    edgesResolvedRef.current = true;

    const hydrate = (stored: StoredEdge[]) => {
      const ids = new Set(connections.map((c) => c.id));
      const nodeMap = new Map(nodes.map((n) => [n.id, n]));
      const hydrated: SynapseEdge[] = [];
      for (const e of stored) {
        if (!ids.has(e.source) || !ids.has(e.target)) continue;
        // Respect nearest-side handles when the saved edge lacks them
        let { sourceHandle, targetHandle } = e;
        if (!sourceHandle || !targetHandle) {
          const sp = nodeMap.get(e.source)?.position ?? autoPosition(0);
          const tp = nodeMap.get(e.target)?.position ?? autoPosition(1);
          const nearest = nearestHandles(sp, tp);
          sourceHandle = sourceHandle ?? nearest.sourceHandle;
          targetHandle = targetHandle ?? nearest.targetHandle;
        }
        hydrated.push({
          id: e.id,
          source: e.source,
          target: e.target,
          sourceHandle,
          targetHandle,
          type: "synapse",
          interactionWidth: 24,
          data: { active: false },
        });
      }
        edgesResolvedRef.current = true;
      setEdges(hydrated);
    };

    (async () => {
      try {
        const res = await fetch("/api/topology");
        if (res.ok) {
          const json = (await res.json()) as { edges?: StoredEdge[] };
          if (Array.isArray(json.edges)) {
            hydrate(json.edges);
            return;
          }
        }
      } catch {
        // fall through to localStorage
      }
      const local = loadStoredEdges();
      if (local !== null) {
        hydrate(local);
          return;
      }
        // Never configured → allow default seeding
        edgesResolvedRef.current = true;
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connections]);

  // Seed edges from connectsTo ONLY when no saved edge list exists anywhere
  // (server or localStorage). Once resolved, telemetry polls and connection
  // updates never touch the edge list.
  useEffect(() => {
    if (!edgesResolvedRef.current) return;
    if (loadStoredEdges() !== null) return;
    const ids = new Set(connections.map((c) => c.id));
    setEdges((prev) => {
      if (prev.length > 0) return prev;
      const nodeMap = new Map(nodes.map((n) => [n.id, n]));
      const seeded: SynapseEdge[] = [];
      for (const conn of connections) {
        for (const target of conn.connectsTo) {
          if (!ids.has(target)) continue;
          const edgeId = `${conn.id}->${target}`;
          if (deletedEdgeIdsRef.current.has(edgeId)) continue;
          const sp = nodeMap.get(conn.id)?.position ?? autoPosition(0);
          const tp = nodeMap.get(target)?.position ?? autoPosition(1);
          const { sourceHandle, targetHandle } = nearestHandles(sp, tp);
          seeded.push({
            id: `${conn.id}->${target}`,
            source: conn.id,
            target,
            sourceHandle,
            targetHandle,
            type: "synapse",
            interactionWidth: 24,
            data: { active: false },
          });
        }
      }
      if (seeded.length === 0) return prev;
      return [...prev, ...seeded];
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [connections, setEdges]);

  // Live edge animation state follows endpoint health (data-only merge)
  useEffect(() => {
    if (!status) return;
    const statusMap = new Map(
      status.nodes.map((n) => [n.connectionId, n.status]),
    );
    setEdges((prev) =>
      prev.map((e) => {
        const cur = e.data as SynapseEdgeData | undefined;
        const bothOnline =
          statusMap.get(e.source) === "online" && statusMap.get(e.target) === "online";
        if (cur?.active === bothOnline) return e;
        return { ...e, data: { active: bothOnline } };
      }),
    );
  }, [status, setEdges]);

  const handleAutoLayout = useCallback(() => {
    try {
      localStorage.removeItem(POSITION_KEY);
      localStorage.removeItem(EDGE_KEY);
    } catch {
      // non-critical
    }
    positionsRef.current = {};
    // Reset Layout is an explicit user action — clear the deletion guard too
    deletedEdgeIdsRef.current = new Set();
    setNodes((prev) =>
      prev.map((n, i) => ({ ...n, position: autoPosition(i) })),
    );
    // Re-seed default edges from connectsTo
    const ids = new Set(connections.map((c) => c.id));
    setEdges(() => {
      const seeded: SynapseEdge[] = [];
      connections.forEach((conn, i) => {
        for (const target of conn.connectsTo) {
          if (!ids.has(target)) continue;
          const sp = autoPosition(i);
          const tp = autoPosition(connections.findIndex((c) => c.id === target));
          const { sourceHandle, targetHandle } = nearestHandles(sp, tp);
          seeded.push({
            id: `${conn.id}->${target}`,
            source: conn.id,
            target,
            sourceHandle,
            targetHandle,
            type: "synapse",
            interactionWidth: 24,
            data: { active: false },
          });
        }
      });
      return seeded;
    });
    setTimeout(() => fitView(fitOpts), 0);
  }, [setNodes, setEdges, connections, fitView, fitOpts]);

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
        body: JSON.stringify({ positions, connectsTo, edges }),
      });
      if (!res.ok) throw new Error(`Save failed (${res.status})`);
      // Update the in-memory saved-position snapshot from current nodes
      positionsRef.current = positions;
      // Persist dragged positions locally too (server copy wins after reload)
      try {
        localStorage.setItem(POSITION_KEY, JSON.stringify(positions));
        storeEdges(edges);
      } catch {
        // non-critical
      }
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

  return (
    <div ref={wrapperRef} className="relative w-full h-full">
      {editMode && (
        <div className="absolute top-2 right-2 z-10 flex items-center gap-1.5">
          <button
            onClick={toggleEdgeStyle}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#11141D]/90 border border-white/[0.1] text-[10px] text-gray-400 hover:text-gray-200 transition-colors"
            title={
              edgeStyle === "flowing"
                ? "Edge style: flowing (animated dots) — click for solid"
                : "Edge style: solid — click for flowing"
            }
          >
            {edgeStyle === "flowing" ? <Waves size={11} /> : <Minus size={11} />}
            {edgeStyle === "flowing" ? "Flowing" : "Solid"}
          </button>
          <button
            onClick={handleAutoLayout}
            className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#11141D]/90 border border-white/[0.1] text-[10px] text-gray-400 hover:text-gray-200 transition-colors"
            title="Reset layout: auto-arrange nodes and fit view"
          >
            <LayoutGrid size={11} />
            Reset Layout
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
        edges={edges.map((e) => ({ interactionWidth: 24, ...e }))}
        onEdgesChange={onEdgesChange}
        nodeTypes={nodeTypes}
        edgeTypes={edgeTypes}
        onConnect={onConnect}
        onNodeClick={(_, node) => onNodeClick(node.id)}
        onEdgeClick={(_, edge) => {
          if (editMode) removeEdge(edge.id);
        }}
        onNodeDragStart={onNodeDragStart}
        onNodeDragStop={onNodeDragStop}
        connectionLineComponent={SynapseConnectionLine}
        connectionMode={ConnectionMode.Loose}
        isValidConnection={(connection) =>
          Boolean(connection.source && connection.target) &&
          connection.source !== connection.target
        }
        autoPanOnNodeDrag={false}
        nodesDraggable={editMode}
        nodesConnectable={editMode}
        elementsSelectable={editMode}
        edgesFocusable={editMode}
        snapToGrid={editMode}
        snapGrid={[GRID, GRID]}
        deleteKeyCode={null}
        zoomOnScroll={false}
        zoomOnDoubleClick={false}
        minZoom={0.2}
        maxZoom={1.5}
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

export function TopologyMap(props: TopologyMapProps) {
  // useReactFlow (fitView etc.) requires a ReactFlowProvider ancestor
  return (
    <ReactFlowProvider>
      <TopologyMapInner {...props} />
    </ReactFlowProvider>
  );
}

function TopologyMapInner({ onNodeClick }: TopologyMapProps) {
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

  const onlineCount = status
    ? status.nodes.filter((n) => n.status === "online").length
    : 0;
  const totalCount = status?.nodes.length ?? 0;

  if (connections.length === 0) return null;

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

      <div
        className={`rounded-lg overflow-hidden transition-[height] duration-200 ${
          editMode
            ? "topology-editing h-[360px] lg:h-[440px]"
            : "h-[240px] lg:h-[280px]"
        }`}
      >
        <TopologyEditor
          connections={connections}
          editMode={editMode}
          onNodeClick={onNodeClick}
        />
      </div>
    </div>
  );
}