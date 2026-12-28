"use client";

import { useEffect, useState } from "react";
import { Activity, ChevronDown, ChevronUp, Trash2 } from "lucide-react";
import { useDashboard } from "./DashboardProvider";
import type { ActivityCategory } from "./DashboardProvider";

const COLLAPSE_KEY = "synapse-activity-collapsed";

const CATEGORY_DOT: Record<ActivityCategory, string> = {
  health: "bg-emerald",
  memory: "bg-indigo",
  system: "bg-cyan",
};

const FILTERS: { id: "all" | ActivityCategory; label: string }[] = [
  { id: "all", label: "All" },
  { id: "health", label: "Health" },
  { id: "memory", label: "Memory" },
  { id: "system", label: "System" },
];

function formatTime(ts: number): string {
  return new Date(ts).toLocaleTimeString([], {
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function LiveActivityPanel({
  onNodeClick,
}: {
  onNodeClick: (connectionId: string) => void;
}) {
  const { activity, clearActivity } = useDashboard();
  const [filter, setFilter] = useState<"all" | ActivityCategory>("all");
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

  const events =
    filter === "all" ? activity : activity.filter((e) => e.category === filter);

  // Collapsed: thin header bar (feed unmounted so it consumes zero CPU
  // while collapsed)
  if (collapsed) {
    return (
      <div className="surface-panel px-4 py-2.5 flex items-center justify-between h-full">
        <div className="flex items-center gap-2 min-w-0">
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald opacity-40" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald" />
          </span>
          <Activity size={14} className="text-emerald/60 shrink-0" />
          <span className="text-xs font-medium text-gray-400 truncate">Live Activity</span>
          <span className="telemetry text-[10px] text-gray-600 shrink-0">
            {activity.length} events
          </span>
        </div>
        <button
          onClick={toggleCollapsed}
          className="p-1 rounded hover:bg-white/[0.06] text-gray-500 hover:text-gray-300 transition-colors"
          title="Expand live activity"
        >
          <ChevronDown size={14} />
        </button>
      </div>
    );
  }

  return (
    <div className="surface-panel p-3 flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 mb-2">
        <div className="flex items-center gap-2 min-w-0">
          <span className="relative flex h-2 w-2 shrink-0">
            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald opacity-40" />
            <span className="relative inline-flex rounded-full h-2 w-2 bg-emerald" />
          </span>
          <Activity size={12} className="text-emerald/60 shrink-0" />
          <span className="text-[11px] font-medium text-gray-500 uppercase tracking-wider truncate">
            Live Activity
          </span>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            onClick={clearActivity}
            className="p-1 rounded text-gray-600 hover:text-gray-300 hover:bg-white/[0.06] transition-colors"
            title="Clear activity"
          >
            <Trash2 size={11} />
          </button>
          <button
            onClick={toggleCollapsed}
            className="p-1 rounded hover:bg-white/[0.06] text-gray-500 hover:text-gray-300 transition-colors"
            title="Collapse live activity"
          >
            <ChevronUp size={14} />
          </button>
        </div>
      </div>

      {/* Filter pills */}
      <div className="flex items-center gap-1 mb-2">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            onClick={() => setFilter(f.id)}
            className={`px-2 py-0.5 rounded-full text-[10px] transition-colors ${
              filter === f.id
                ? "bg-white/[0.08] text-gray-200"
                : "text-gray-600 hover:text-gray-400"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      {/* Feed */}
      <div className="flex-1 overflow-y-auto custom-scroll -mr-1 pr-1 flex flex-col gap-1.5 min-h-0 max-h-[240px]">
        {events.length === 0 && (
          <div className="text-[11px] text-gray-600 py-4 text-center">
            No activity yet — events appear as nodes change, memories ingest, and you edit the stack.
          </div>
        )}
        {events.map((event) => (
          <button
            key={event.id}
            onClick={() => event.connectionId && onNodeClick(event.connectionId)}
            disabled={!event.connectionId}
            className={`flex items-start gap-2 text-left rounded-md px-2 py-1.5 transition-colors ${
              event.connectionId
                ? "hover:bg-white/[0.04] cursor-pointer"
                : "cursor-default"
            }`}
          >
            <span
              className={`mt-1 h-1.5 w-1.5 rounded-full shrink-0 ${CATEGORY_DOT[event.category]}`}
            />
            <span className="flex-1 min-w-0">
              {event.nodeLabel && (
                <span className="inline-block px-1.5 py-px mr-1.5 rounded bg-white/[0.05] border border-white/[0.07] text-[9px] text-gray-400 align-middle">
                  {event.nodeLabel}
                </span>
              )}
              <span className="text-[11px] text-gray-300 align-middle">
                {event.message}
              </span>
            </span>
            <span className="telemetry text-[9px] text-gray-600 shrink-0 mt-0.5">
              {formatTime(event.timestamp)}
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}