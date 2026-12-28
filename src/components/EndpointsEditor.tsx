"use client";

import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import type { ServiceEndpoint, ServiceProtocol } from "@/lib/types";

/** Draft row for the inline endpoints editor (port kept as string) */
export interface EndpointDraft {
  id: string;
  name: string;
  protocol: ServiceProtocol;
  host: string;
  port: string;
  path: string;
}

export function newEndpointDraft(): EndpointDraft {
  return {
    id: `ep-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
    name: "",
    protocol: "http",
    host: "",
    port: "",
    path: "/",
  };
}

/** Validate + convert drafts to ServiceEndpoint[]; returns null on error */
export function draftsToEndpoints(drafts: EndpointDraft[]): ServiceEndpoint[] | string {
  const out: ServiceEndpoint[] = [];
  for (const d of drafts) {
    const port = parseInt(d.port, 10);
    if (!d.name.trim() || !d.host.trim() || Number.isNaN(port)) {
      return `Endpoint "${d.name || "(unnamed)"}" needs a name, host, and numeric port`;
    }
    out.push({
      id: d.id,
      name: d.name.trim(),
      protocol: d.protocol,
      host: d.host.trim(),
      port,
      ...(d.path.trim() && { path: d.path.trim() }),
    });
  }
  return out;
}

const inputCls =
  "px-2 py-1.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-xs text-gray-200 placeholder-gray-600 focus:outline-none focus:border-cyan/40";

/**
 * Inline endpoints editor for "services" watchlist connections:
 * compact editable rows (name, protocol, host, port, path) with add/delete.
 */
export function EndpointsEditor({
  endpoints,
  onChange,
}: {
  endpoints: EndpointDraft[];
  onChange: (next: EndpointDraft[]) => void;
}) {
  const update = (id: string, patch: Partial<EndpointDraft>) => {
    onChange(endpoints.map((d) => (d.id === id ? { ...d, ...patch } : d)));
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-between">
        <label className="block text-xs font-medium text-gray-400">Endpoints</label>
        <button
          type="button"
          onClick={() => onChange([...endpoints, newEndpointDraft()])}
          className="flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-medium bg-cyan/10 text-cyan/90 hover:bg-cyan/20 transition-colors"
        >
          <Plus size={11} />
          Add Endpoint
        </button>
      </div>

      {endpoints.length === 0 && (
        <p className="text-[10px] text-gray-600">
          No endpoints yet — add at least one service to watch.
        </p>
      )}

      <div className="flex flex-col gap-1.5 max-h-72 overflow-y-auto custom-scroll -mr-1 pr-1">
        {endpoints.map((d) => (
          <div key={d.id} className="flex items-center gap-1.5">
            <input
              value={d.name}
              onChange={(e) => update(d.id, { name: e.target.value })}
              placeholder="Name"
              className={`${inputCls} flex-1 min-w-0`}
            />
            <select
              value={d.protocol}
              onChange={(e) =>
                update(d.id, { protocol: e.target.value as ServiceProtocol })
              }
              className="px-1.5 py-1.5 rounded-md bg-white/[0.04] border border-white/[0.08] text-xs text-gray-200 focus:outline-none focus:border-cyan/40"
              title="Protocol"
            >
              <option value="http">http</option>
              <option value="https">https</option>
              <option value="tcp">tcp</option>
              <option value="udp">udp</option>
            </select>
            <input
              value={d.host}
              onChange={(e) => update(d.id, { host: e.target.value })}
              placeholder="Host / IP"
              className={`${inputCls} flex-1 min-w-0 telemetry`}
            />
            <input
              value={d.port}
              onChange={(e) => update(d.id, { port: e.target.value })}
              placeholder="Port"
              inputMode="numeric"
              className={`${inputCls} w-14 telemetry`}
            />
            {(d.protocol === "http" || d.protocol === "https") && (
              <input
                value={d.path}
                onChange={(e) => update(d.id, { path: e.target.value })}
                placeholder="/"
                className={`${inputCls} w-14 telemetry`}
                title="Health check path"
              />
            )}
            <button
              type="button"
              onClick={() => onChange(endpoints.filter((x) => x.id !== d.id))}
              className="p-1.5 rounded text-gray-600 hover:text-rose hover:bg-rose/10 transition-colors shrink-0"
              title="Delete endpoint"
            >
              <Trash2 size={12} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}