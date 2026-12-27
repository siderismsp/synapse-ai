"use client";

import { useState, useEffect, useRef, useCallback } from "react";
import { useDashboard } from "./DashboardProvider";
import { Search, RefreshCw, Plus, ExternalLink, Plug } from "lucide-react";

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onInspect: (connectionId: string) => void;
  onAddConnection: () => void;
  onOpenSetup?: () => void;
}

export function CommandPalette({
  open,
  onClose,
  onInspect,
  onAddConnection,
  onOpenSetup,
}: CommandPaletteProps) {
  const { connections, refresh, demoMode, toggleDemoMode } = useDashboard();
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const commands = [
    {
      id: "refresh",
      label: "Force refresh all providers",
      icon: <RefreshCw size={14} />,
      action: () => {
        refresh();
        onClose();
      },
    },
    {
      id: "add-connection",
      label: "Add new connection",
      icon: <Plus size={14} />,
      action: () => {
        onAddConnection();
        onClose();
      },
    },
    ...(onOpenSetup
      ? [
          {
            id: "open-setup",
            label: "Open Initial Setup",
            icon: <Plug size={14} />,
            action: () => {
              onOpenSetup();
              onClose();
            },
          },
        ]
      : []),
    {
      id: "toggle-demo",
      label: demoMode ? "Disable Demo Mode" : "Enable Demo Mode",
      icon: <RefreshCw size={14} />,
      action: () => {
        toggleDemoMode();
        onClose();
      },
    },
    ...connections.map((conn) => ({
      id: `inspect-${conn.id}`,
      label: `Inspect: ${conn.name}`,
      icon: <Search size={14} />,
      action: () => {
        onInspect(conn.id);
        onClose();
      },
    })),
    ...connections
      .filter((c) => c.webUiUrl)
      .map((conn) => ({
        id: `open-${conn.id}`,
        label: `Open UI: ${conn.name}`,
        icon: <ExternalLink size={14} />,
        action: () => {
          window.open(conn.webUiUrl!, "_blank");
          onClose();
        },
      })),
  ];

  const filtered = commands.filter((cmd) =>
    cmd.label.toLowerCase().includes(query.toLowerCase()),
  );

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 50);
    }
  }, [open]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) => Math.min(prev + 1, filtered.length - 1));
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) => Math.max(prev - 1, 0));
      } else if (e.key === "Enter") {
        e.preventDefault();
        filtered[selectedIndex]?.action();
      } else if (e.key === "Escape") {
        onClose();
      }
    },
    [filtered, selectedIndex, onClose],
  );

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 bg-black/50 z-50 modal-backdrop flex items-start justify-center pt-[15vh]"
      onClick={onClose}
    >
      <div
        className="surface-panel-elevated w-full max-w-lg mx-4 modal-content overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Search input */}
        <div className="flex items-center gap-3 px-4 py-3 border-b border-white/[0.06]">
          <Search size={16} className="text-gray-500" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            onKeyDown={handleKeyDown}
            placeholder="Type a command…"
            className="flex-1 bg-transparent text-sm text-gray-200 placeholder-gray-600 focus:outline-none"
          />
          <kbd className="px-1.5 py-0.5 rounded text-[10px] text-gray-600 bg-white/[0.04] border border-white/[0.06]">
            ESC
          </kbd>
        </div>

        {/* Command list */}
        <div className="max-h-64 overflow-y-auto custom-scroll py-1">
          {filtered.length === 0 && (
            <div className="px-4 py-3 text-xs text-gray-600">No commands found</div>
          )}
          {filtered.map((cmd, idx) => (
            <button
              key={cmd.id}
              onClick={cmd.action}
              className={`w-full flex items-center gap-3 px-4 py-2 text-left text-sm transition-colors ${
                idx === selectedIndex
                  ? "bg-white/[0.06] text-gray-200"
                  : "text-gray-400 hover:bg-white/[0.03]"
              }`}
            >
              <span className="text-gray-500">{cmd.icon}</span>
              {cmd.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}