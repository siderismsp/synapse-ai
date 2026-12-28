"use client";

import { useRef, useEffect, useState, useCallback, useMemo } from "react";
import { Loader2, AlertCircle, Pause, Play } from "lucide-react";
import type {
  HindsightGraphResponse,
  HindsightGraphNode,
} from "@/app/api/hindsight/[id]/graph/route";

// --- Layout types ---

interface LayoutNode {
  id: string;
  x: number;
  y: number;
  vx: number;
  vy: number;
  degree: number;
  node: HindsightGraphNode;
}

interface LayoutEdge {
  id: string;
  a: number; // index into nodes
  b: number;
  linkType?: string;
}

interface MemoryConstellationProps {
  connectionId: string;
  /** Optional Hindsight bank to visualize; defaults to the server-side bank */
  bankId?: string;
  /** compact = dashboard card (auto-fit, no controls); interactive = drawer */
  mode: "compact" | "interactive";
  /** Height in px for the canvas (compact default 140, interactive ~360) */
  height?: number;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

/** Muted indigo (#7c6cf0) → warm coral (#f07152) scale by link count */
function degreeColor(t: number): RGB {
  const from: [number, number, number] = [124, 108, 240]; // #7c6cf0
  const to: [number, number, number] = [240, 113, 82]; // #f07152
  const clamped = Math.max(0, Math.min(1, t));
  const r = Math.round(from[0] + (to[0] - from[0]) * clamped);
  const g = Math.round(from[1] + (to[1] - from[1]) * clamped);
  const b = Math.round(from[2] + (to[2] - from[2]) * clamped);
  return { r, g, b };
}

/** Max edges rendered in compact mode (keeps the mini-card crisp) */
const COMPACT_MAX_EDGES = 1500;

export function MemoryConstellation({
  connectionId,
  bankId,
  mode,
  height,
}: MemoryConstellationProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);

  const [graph, setGraph] = useState<HindsightGraphResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paused, setPaused] = useState(false);
  const [selected, setSelected] = useState<HindsightGraphNode | null>(null);
  const [hovered, setHovered] = useState<number | null>(null);

  const canvasHeight = height ?? (mode === "compact" ? 140 : 360);

  // --- Fetch graph ---
  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const qs = bankId ? `?bank_id=${encodeURIComponent(bankId)}` : "";
    fetch(`/api/hindsight/${connectionId}/graph${qs}`)
      .then(async (res) => {
        const data: HindsightGraphResponse = await res.json();
        if (cancelled) return;
        if (!res.ok || data.error) {
          setError(data.error ?? `Request failed (${res.status})`);
          setGraph(null);
        } else {
          setGraph(data);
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
  }, [connectionId, bankId]);

  // --- Build layout model (force simulation input) ---
  const layout = useMemo(() => {
    if (!graph || graph.nodes.length === 0) return null;

    const indexById = new Map<string, number>();
    const nodes: LayoutNode[] = graph.nodes.map((n, i) => {
      indexById.set(n.id, i);
      return {
        id: n.id,
        // Deterministic pseudo-random initial placement in a disc
        x: Math.cos(i * 2.399963) * (40 + (i % 17) * 6),
        y: Math.sin(i * 2.399963) * (40 + (i % 13) * 7),
        vx: 0,
        vy: 0,
        degree: 0,
        node: n,
      };
    });

    const edges: LayoutEdge[] = [];
    for (const e of graph.edges) {
      const a = indexById.get(e.source);
      const b = indexById.get(e.target);
      if (a !== undefined && b !== undefined && a !== b) {
        edges.push({ id: e.id, a, b, linkType: e.linkType });
        nodes[a].degree++;
        nodes[b].degree++;
      }
    }

    // In compact mode, cap rendered edges to the strongest (highest-weight)
    // links so the mini-card stays crisp with 10k+ edges.
    let renderEdges = edges;
    if (mode === "compact" && edges.length > COMPACT_MAX_EDGES) {
      const weightById = new Map<string, number>();
      for (const ge of graph.edges) {
        weightById.set(ge.id, ge.weight ?? 1);
      }
      renderEdges = [...edges]
        .sort((x, y) => (weightById.get(y.id) ?? 1) - (weightById.get(x.id) ?? 1))
        .slice(0, COMPACT_MAX_EDGES);
    }

    const maxDegree = Math.max(1, ...nodes.map((n) => n.degree));
    return { nodes, edges: renderEdges, maxDegree };
  }, [graph, mode]);

  // Pan/zoom + hover state (interactive mode)
  const viewRef = useRef({ scale: 1, offsetX: 0, offsetY: 0 });
  const dragRef = useRef<{ dragging: boolean; lastX: number; lastY: number }>({
    dragging: false,
    lastX: 0,
    lastY: 0,
  });
  const hoveredRef = useRef<number | null>(null);
  hoveredRef.current = hovered;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const selectedRef = useRef(selected);
  selectedRef.current = selected;

  // Ambient rotation state (radians; smoothed velocity for ease in/out)
  const rotationRef = useRef({ angle: 0, velocity: 0 });
  // Set by the render loop; interaction handlers use it to repaint an
  // idle (parked) canvas without running a continuous animation loop.
  const scheduleRef = useRef<() => void>(() => undefined);

  // Repaint on interaction/pause changes so a parked canvas updates
  useEffect(() => {
    scheduleRef.current();
  }, [hovered, selected, paused, layout]);

  // --- Render + simulation loop ---
  useEffect(() => {
    if (!layout) return;
    const canvas = canvasRef.current;
    const container = containerRef.current;
    if (!canvas || !container) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    let raf = 0;
    let idleTimeout: ReturnType<typeof setTimeout> | null = null;
    let simSteps = 0; // cool-down: stop simulating after layout settles
    let lastFrame = performance.now();
    let lastIdleDraw = 0;

    const resize = () => {
      const w = container.clientWidth;
      canvas.width = w * dpr;
      canvas.height = canvasHeight * dpr;
      canvas.style.width = `${w}px`;
      canvas.style.height = `${canvasHeight}px`;
    };
    resize();
    const observer = new ResizeObserver(() => {
      resize();
      // Repaint immediately so a resize never leaves a stretched frame
      scheduleDraw();
    });
    observer.observe(container);

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;

    // In compact mode, paint a faint static backdrop the moment the canvas
    // appears — the auto-fit view can otherwise show a collapsed cloud of
    // nodes for the first ~second while the simulation settles.
    const paintBackdrop = () => {
      const l = layoutRef.current;
      const ctx = canvas.getContext("2d");
      if (!l || !ctx) return;
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;
      let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
      for (const n of l.nodes) {
        if (n.x < minX) minX = n.x;
        if (n.x > maxX) maxX = n.x;
        if (n.y < minY) minY = n.y;
        if (n.y > maxY) maxY = n.y;
      }
      const spanX = Math.max(1, maxX - minX);
      const spanY = Math.max(1, maxY - minY);
      const bs = Math.min((w - 16) / (spanX * 1.45), (h - 16) / (spanY * 1.45), 3);
      const bx = w / 2 - ((minX + maxX) / 2) * bs;
      const by = h / 2 - ((minY + maxY) / 2) * bs;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.translate(bx, by);
      ctx.scale(bs, bs);
      ctx.lineWidth = 0.5 / bs;
      for (const e of l.edges) {
        const na = l.nodes[e.a];
        const nb = l.nodes[e.b];
        ctx.strokeStyle = "rgba(37, 99, 235, 0.05)";
        ctx.beginPath();
        ctx.moveTo(na.x, na.y);
        ctx.lineTo(nb.x, nb.y);
        ctx.stroke();
      }
      for (const n of l.nodes) {
        const t = l.maxDegree > 0 ? n.degree / l.maxDegree : 0;
        const radius = 1.5 + t * 1.5;
        const { r, g, b } = degreeColor(t);
        ctx.beginPath();
        ctx.arc(n.x, n.y, radius, 0, Math.PI * 2);
        ctx.fillStyle = `rgb(${r}, ${g}, ${b})`;
        ctx.fill();
      }
    };
    if (mode === "compact" && layout) paintBackdrop();

    // Whether the scene is currently in motion (rotating, settling layout,
    // or easing hover/selection highlights). When false we can idle.
    const isAnimating = () => {
      if (pausedRef.current) return false;
      if (hoveredRef.current !== null || selectedRef.current !== null) return true;
      if (
        mode === "compact" &&
        !reducedMotion &&
        simSteps < (mode === "compact" ? 120 : 400)
      ) {
        return true;
      }
      return Math.abs(rotationRef.current.velocity) > 0.0005;
    };

    const draw = () => {
      raf = 0;
      const l = layoutRef.current;
      if (!l) return;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const w = canvas.width / dpr;
      const h = canvas.height / dpr;
      const now = performance.now();

      // --- Delta time (clamped so tab-switches don't cause jumps) ---
      const dt = Math.min((now - lastFrame) / 1000, 0.1); // seconds, max 100ms
      lastFrame = now;

      // --- Ambient rotation ---
      // Target velocity: ~0.05 rad/s when rotating, 0 when paused.
      // Smart pause: dragging or hovering suppresses rotation, and an
      // explicit selection freezes it completely (the graph locks in place
      // while a memory is inspected). The Pause/Play button toggles it in
      // both compact and interactive modes.
      const tabHidden = document.hidden;
      const rotationEnabled =
        !tabHidden && !pausedRef.current && hoveredRef.current === null;
      const selectionFrozen =
        mode === "interactive" && selectedRef.current !== null;
      const targetVelocity =
        rotationEnabled && !selectionFrozen ? 0.05 : 0;
      // Smooth ease toward target (exponential approach, ~0.5s time constant)
      const rot = rotationRef.current;
      rot.velocity += (targetVelocity - rot.velocity) * Math.min(1, dt * 2);
      rot.angle += rot.velocity * dt;

      // --- Simulation step (skip when paused or settled) ---
      const settleThreshold = mode === "compact" ? 120 : 400;
      const simulate =
        !pausedRef.current &&
        !reducedMotion &&
        (mode === "compact" ? simSteps < settleThreshold : true);

      if (simulate && mode === "compact") simSteps++;

      if (simulate) {
        const { nodes, edges } = l;
        // Repulsion (approximate: only neighbors within a radius via grid)
        const cell = 90;
        const grid = new Map<string, number[]>();
        for (let i = 0; i < nodes.length; i++) {
          const key = `${Math.floor(nodes[i].x / cell)},${Math.floor(nodes[i].y / cell)}`;
          const bucket = grid.get(key);
          if (bucket) bucket.push(i);
          else grid.set(key, [i]);
        }
        for (let i = 0; i < nodes.length; i++) {
          const ni = nodes[i];
          const cx = Math.floor(ni.x / cell);
          const cy = Math.floor(ni.y / cell);
          for (let dx = -1; dx <= 1; dx++) {
            for (let dy = -1; dy <= 1; dy++) {
              const bucket = grid.get(`${cx + dx},${cy + dy}`);
              if (!bucket) continue;
              for (const j of bucket) {
                if (j <= i) continue;
                const nj = nodes[j];
                let ddx = ni.x - nj.x;
                let ddy = ni.y - nj.y;
                let dist2 = ddx * ddx + ddy * ddy;
                if (dist2 < 1) {
                  ddx = (i % 7) - 3;
                  ddy = (j % 5) - 2;
                  dist2 = 1;
                }
                if (dist2 > cell * cell) continue;
                const force = 420 / dist2;
                const dist = Math.sqrt(dist2);
                ni.vx += (ddx / dist) * force;
                ni.vy += (ddy / dist) * force;
                nj.vx -= (ddx / dist) * force;
                nj.vy -= (ddy / dist) * force;
              }
            }
          }
        }
        // Spring attraction along edges
        for (const e of edges) {
          const na = nodes[e.a];
          const nb = nodes[e.b];
          const dx = nb.x - na.x;
          const dy = nb.y - na.y;
          const dist = Math.sqrt(dx * dx + dy * dy) || 1;
          const target = 110;
          const force = (dist - target) * 0.002;
          na.vx += (dx / dist) * force * dist;
          na.vy += (dy / dist) * force * dist;
          nb.vx -= (dx / dist) * force * dist;
          nb.vy -= (dy / dist) * force * dist;
        }
        // Gentle centering + integrate
        for (const n of nodes) {
          n.vx -= n.x * 0.0006;
          n.vy -= n.y * 0.0006;
          n.vx *= 0.85;
          n.vy *= 0.85;
          n.x += n.vx;
          n.y += n.vy;
        }
      }

      // --- Auto-fit transform (compact) or apply pan/zoom (interactive) ---
      let scale: number;
      let ox: number;
      let oy: number;
      if (mode === "compact") {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const n of l.nodes) {
          if (n.x < minX) minX = n.x;
          if (n.x > maxX) maxX = n.x;
          if (n.y < minY) minY = n.y;
          if (n.y > maxY) maxY = n.y;
        }
        const spanX = Math.max(1, maxX - minX);
        const spanY = Math.max(1, maxY - minY);
        // Fit the *rotating* silhouette: rotation sweeps nodes up to ~1.42x
        // the bbox diagonal from center, and node radii scale with `scale`.
        // Reserve a margin for the largest node radius + glow so nothing
        // gets clipped at the canvas edges.
        const maxNodePx = 3 + 2.2 * 3; // max radius + glow multiplier in compact mode
        const rotSpanX = spanX * 1.45;
        const rotSpanY = spanY * 1.45;
        scale = Math.min(
          (w - maxNodePx * 2) / rotSpanX,
          (h - maxNodePx * 2) / rotSpanY,
          3,
        );
        scale = Math.max(scale, 0.01);
        ox = w / 2 - ((minX + maxX) / 2) * scale;
        oy = h / 2 - ((minY + maxY) / 2) * scale;
        viewRef.current = { scale, offsetX: ox, offsetY: oy };
      } else {
        const v = viewRef.current;
        scale = v.scale;
        ox = v.offsetX + w / 2;
        oy = v.offsetY + h / 2;
      }

      // --- Draw ---
      // Rotation is applied around the graph's visual center so both modes
      // orbit consistently. The angle updates even while eased to 0 so the
      // transform stays continuous.
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      ctx.translate(ox, oy);
      ctx.scale(scale, scale);

      // Compute rotated position for a world point
      const cosA = Math.cos(rot.angle);
      const sinA = Math.sin(rot.angle);
      // Center of rotation: graph centroid in world space
      let cxWorld = 0;
      let cyWorld = 0;
      for (const n of l.nodes) {
        cxWorld += n.x;
        cyWorld += n.y;
      }
      cxWorld /= l.nodes.length;
      cyWorld /= l.nodes.length;

      // Rotate each node's effective position (we rotate the coordinate
      // frame rather than mutating node.x/y so physics stays untouched)
      const rx = (x: number, y: number): [number, number] => {
        const dx = x - cxWorld;
        const dy = y - cyWorld;
        return [
          cxWorld + dx * cosA - dy * sinA,
          cyWorld + dx * sinA + dy * cosA,
        ];
      };

      const hoverIdx = hoveredRef.current;
      const selIdx =
        selectedRef.current != null
          ? l.nodes.findIndex((n) => n.id === selectedRef.current!.id)
          : -1;
      const highlightIdx = hoverIdx ?? (selIdx >= 0 ? selIdx : null);

      // Edges
      const connectedToHover = new Set<number>();
      if (highlightIdx !== null) {
        for (const e of l.edges) {
          if (e.a === highlightIdx) connectedToHover.add(e.b);
          if (e.b === highlightIdx) connectedToHover.add(e.a);
        }
      }

      // Skip the trig entirely when rotation is effectively idle
      const rotating = Math.abs(rot.velocity) > 0.0005;
      const px = (x: number, y: number): [number, number] =>
        rotating ? rx(x, y) : [x, y];

      ctx.lineWidth = 0.5 / scale;
      for (const e of l.edges) {
        const na = l.nodes[e.a];
        const nb = l.nodes[e.b];
        const isHighlighted =
          highlightIdx !== null &&
          (e.a === highlightIdx || e.b === highlightIdx);
        if (highlightIdx !== null && !isHighlighted) {
          ctx.strokeStyle = "rgba(37, 99, 235, 0.02)";
        } else if (isHighlighted) {
          ctx.strokeStyle = "rgba(96, 165, 250, 0.45)";
          ctx.lineWidth = Math.max(0.8, 1.4 / scale);
        } else {
          ctx.strokeStyle = "rgba(37, 99, 235, 0.05)";
        }
        const [ax, ay] = px(na.x, na.y);
        const [bx, by] = px(nb.x, nb.y);
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.lineTo(bx, by);
        ctx.stroke();
      }

      // Nodes
      const [minR, maxR] = mode === "compact" ? [1.5, 3] : [2, 4.5];
      for (let i = 0; i < l.nodes.length; i++) {
        const n = l.nodes[i];
        const [nx, ny] = px(n.x, n.y);
        const t = n.degree / l.maxDegree;
        const radius = minR + t * (maxR - minR);
        const { r, g, b } = degreeColor(t);
        const dimmed =
          highlightIdx !== null &&
          i !== highlightIdx &&
          !connectedToHover.has(i);

        // Very subtle soft outer glow for well-connected nodes
        if (!dimmed && (t > 0.4 || i === highlightIdx)) {
          ctx.beginPath();
          ctx.arc(nx, ny, radius * 2.2, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(${r}, ${g}, ${b}, 0.06)`;
          ctx.fill();
        }

        ctx.beginPath();
        ctx.arc(nx, ny, radius, 0, Math.PI * 2);
        ctx.fillStyle = dimmed
          ? `rgba(${r}, ${g}, ${b}, 0.15)`
          : `rgb(${r}, ${g}, ${b})`;
        ctx.fill();

        if (i === highlightIdx) {
          ctx.beginPath();
          ctx.arc(nx, ny, radius + 2 / scale, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(96, 165, 250, 0.7)";
          ctx.lineWidth = Math.max(1, 1.2 / scale);
          ctx.stroke();
        }
      }

      // --- Scheduling ---
      // Compact mode idles at <=10 FPS ambient motion (or fully stops when
      // paused/hidden/selection-frozen); interactive mode runs at 60 FPS.
      // When nothing is moving the loop stops entirely and resumes only via
      // scheduleDraw() on interaction, new data, or visibility changes.
      if (tabHidden) {
        // Fully idle while the tab is backgrounded; the visibility effect
        // re-kicks the loop when the tab returns.
        return;
      }
      if (mode === "interactive") {
        raf = requestAnimationFrame(draw);
        return;
      }
      if (isAnimating()) {
        raf = requestAnimationFrame(draw);
        return;
      }
      // Idle: throttle ambient rotation to ~10 FPS, then park completely
      // once velocity has fully decayed.
      lastIdleDraw = now;
      idleTimeout = setTimeout(
        () => {
          idleTimeout = null;
          raf = requestAnimationFrame(draw);
        },
        Math.abs(rot.velocity) > 0.0005 ? 100 : 1000,
      );
    };

    // Kick a single frame (or ensure the pending frame/timeout exists).
    const scheduleDraw = () => {
      if (raf || idleTimeout) return;
      lastFrame = performance.now();
      raf = requestAnimationFrame(draw);
    };

    // Expose for interaction handlers (hover/select/pause changes)
    scheduleRef.current = scheduleDraw;
    scheduleDraw();

    const onVisibility = () => {
      if (!document.hidden) scheduleDraw();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      if (raf) cancelAnimationFrame(raf);
      if (idleTimeout) clearTimeout(idleTimeout);
      document.removeEventListener("visibilitychange", onVisibility);
      observer.disconnect();
    };
  }, [layout, mode, canvasHeight]);

  // --- Interaction handlers (interactive mode) ---
  const worldFromEvent = useCallback(
    (e: React.MouseEvent): { x: number; y: number } => {
      const canvas = canvasRef.current!;
      const rect = canvas.getBoundingClientRect();
      const v = viewRef.current;
      const px = e.clientX - rect.left - rect.width / 2 - v.offsetX;
      const py = e.clientY - rect.top - rect.height / 2 - v.offsetY;
      return { x: px / v.scale, y: py / v.scale };
    },
    [],
  );

  const findNodeAt = useCallback(
    (wx: number, wy: number): number | null => {
      const l = layoutRef.current;
      if (!l) return null;
      const v = viewRef.current;
      const hitRadius = Math.max(8, 10 / v.scale);
      // Invert the current rotation so hit-testing matches what's drawn
      const rot = rotationRef.current;
      let cx = 0;
      let cy = 0;
      for (const n of l.nodes) {
        cx += n.x;
        cy += n.y;
      }
      cx /= l.nodes.length;
      cy /= l.nodes.length;
      const cosA = Math.cos(-rot.angle);
      const sinA = Math.sin(-rot.angle);
      const dx0 = wx - cx;
      const dy0 = wy - cy;
      const ux = cx + dx0 * cosA - dy0 * sinA;
      const uy = cy + dx0 * sinA + dy0 * cosA;
      let best: number | null = null;
      let bestDist = hitRadius * hitRadius;
      for (let i = 0; i < l.nodes.length; i++) {
        const dx = l.nodes[i].x - ux;
        const dy = l.nodes[i].y - uy;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestDist) {
          bestDist = d2;
          best = i;
        }
      }
      return best;
    },
    [],
  );

  const handleWheel = useCallback((e: React.WheelEvent) => {
    e.preventDefault();
    const v = viewRef.current;
    const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
    v.scale = Math.max(0.15, Math.min(6, v.scale * factor));
  }, []);

  const handleMouseDown = useCallback((e: React.MouseEvent) => {
    dragRef.current = { dragging: true, lastX: e.clientX, lastY: e.clientY };
  }, []);

  const handleMouseMove = useCallback(
    (e: React.MouseEvent) => {
      if (dragRef.current.dragging) {
        const v = viewRef.current;
        v.offsetX += e.clientX - dragRef.current.lastX;
        v.offsetY += e.clientY - dragRef.current.lastY;
        dragRef.current.lastX = e.clientX;
        dragRef.current.lastY = e.clientY;
        return;
      }
      const { x, y } = worldFromEvent(e);
      const idx = findNodeAt(x, y);
      setHovered(idx);
    },
    [worldFromEvent, findNodeAt],
  );

  const handleMouseUp = useCallback(
    (e: React.MouseEvent) => {
      const wasDragging = dragRef.current.dragging;
      dragRef.current.dragging = false;
      // Treat as a click only if the pointer barely moved
      if (!wasDragging) return;
      const { x, y } = worldFromEvent(e);
      const idx = findNodeAt(x, y);
      if (idx !== null && layoutRef.current) {
        setSelected(layoutRef.current.nodes[idx].node);
      }
    },
    [worldFromEvent, findNodeAt],
  );

  const handleMouseLeave = useCallback(() => {
    dragRef.current.dragging = false;
    setHovered(null);
  }, []);

  // --- Render ---
  if (loading) {
    return (
      <div
        className="flex items-center justify-center text-gray-500"
        style={{ height: canvasHeight }}
      >
        <Loader2 size={16} className="animate-spin text-indigo" />
      </div>
    );
  }

  if (error || !layout) {
    return (
      <div
        className="flex flex-col items-center justify-center gap-2 px-4 text-center"
        style={{ height: canvasHeight }}
      >
        <AlertCircle size={16} className="text-rose" />
        <span className="text-xs text-rose break-all">
          {error ?? "No memories in this bank"}
        </span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-2">
      <div ref={containerRef} className="relative w-full">
        <canvas
          ref={canvasRef}
          className={
            mode === "interactive"
              ? "w-full rounded-lg bg-white/[0.02] border border-white/[0.05] cursor-grab active:cursor-grabbing"
              : "w-full"
          }
          onWheel={mode === "interactive" ? handleWheel : undefined}
          onMouseDown={mode === "interactive" ? handleMouseDown : undefined}
          onMouseMove={mode === "interactive" ? handleMouseMove : undefined}
          onMouseUp={mode === "interactive" ? handleMouseUp : undefined}
          onMouseLeave={mode === "interactive" ? handleMouseLeave : undefined}
        />
        {mode === "interactive" && (
          <div className="absolute top-2 right-2 flex gap-1.5">
            <button
              onClick={() => setPaused((p) => !p)}
              className="p-1.5 rounded-md bg-[#11141D]/80 border border-white/[0.08] text-gray-400 hover:text-gray-200 transition-colors"
              title={paused ? "Resume rotation" : "Pause rotation"}
            >
              {paused ? <Play size={12} /> : <Pause size={12} />}
            </button>
            {selected && (
              <button
                onClick={() => setSelected(null)}
                className="px-2 py-1 rounded-md bg-[#11141D]/80 border border-white/[0.08] text-[10px] text-gray-400 hover:text-gray-200 transition-colors"
              >
                Clear selection
              </button>
            )}
          </div>
        )}
        {mode === "compact" && (
          <button
            onClick={() => setPaused((p) => !p)}
            className="absolute top-0.5 right-0.5 p-1 rounded-md text-gray-600 hover:text-gray-300 opacity-0 group-hover/card:opacity-100 focus-visible:opacity-100 transition-all"
            title={paused ? "Resume rotation" : "Pause rotation"}
          >
            {paused ? <Play size={10} /> : <Pause size={10} />}
          </button>
        )}
      </div>

      {/* Footer */}
      {mode === "compact" ? (
        <div className="telemetry text-[10px] text-gray-500">
          {layout.nodes.length} memories · {layout.edges.length} links
          {graph?.bankId ? (
            <span className="text-gray-600"> · {graph.bankId}</span>
          ) : null}
        </div>
      ) : (
        selected && (
          <div className="rounded-lg border border-indigo/25 bg-indigo/[0.06] px-3.5 py-3 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-indigo truncate">
                {selected.label}
              </span>
              {selected.date && (
                <span className="telemetry text-[10px] text-gray-500 shrink-0">
                  {selected.date.slice(0, 10)}
                </span>
              )}
            </div>
            {selected.text && (
              <p className="text-[11px] text-gray-300 leading-relaxed line-clamp-6">
                {selected.text}
              </p>
            )}
            {selected.entities && (
              <p className="telemetry text-[10px] text-gray-500">
                {selected.entities}
              </p>
            )}
          </div>
        )
      )}
    </div>
  );
}