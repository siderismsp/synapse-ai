"use client";

import { useState, useEffect, useRef } from "react";
import { useDashboard } from "./DashboardProvider";
import { EndpointsEditor, newEndpointDraft, draftsToEndpoints } from "./EndpointsEditor";
import type { EndpointDraft } from "./EndpointsEditor";
import { CardMetricPicker, ProbeStatusNote } from "./CardMetricPicker";
import type { CardMetricsConfig } from "@/lib/types";
import type { ProbeField } from "@/app/api/probe/route";
import { X } from "lucide-react";
import type { ProviderType, ConnectionCategory } from "@/lib/types";

interface ConnectionModalProps {
  open: boolean;
  onClose: () => void;
  editId?: string | null;
}

const PROVIDER_PRESETS: {
  type: ProviderType;
  label: string;
  category: ConnectionCategory;
  defaultUrl: string;
}[] = [
  {
    type: "openai-compat",
    label: "OpenAI-Compatible / Local Engine",
    category: "local-engine",
    defaultUrl: "http://localhost:8080",
  },
  {
    type: "ollama",
    label: "Ollama",
    category: "local-engine",
    defaultUrl: "http://localhost:11434",
  },
  {
    type: "openrouter",
    label: "OpenRouter",
    category: "cloud-router",
    defaultUrl: "https://openrouter.ai/api/v1",
  },
  {
    type: "hermes",
    label: "Hermes Agent Gateway",
    category: "agent",
    defaultUrl: "http://localhost:3100",
  },
  {
    type: "hindsight",
    label: "Hindsight Memory",
    category: "memory",
    defaultUrl: "http://localhost:8181",
  },
  {
    type: "gpu-node",
    label: "GPU Node (nvtop-style)",
    category: "gpu",
    defaultUrl: "http://localhost:9401",
  },
  {
    type: "proxmox",
    label: "Proxmox VE",
    category: "server",
    defaultUrl: "https://192.168.188.188:8006",
  },
  {
    type: "services",
    label: "Services (Endpoint Watchlist)",
    category: "generic",
    defaultUrl: "",
  },
  {
    type: "custom-json",
    label: "Custom JSON Endpoint",
    category: "generic",
    defaultUrl: "",
  },
];

export function ConnectionModal({ open, onClose, editId }: ConnectionModalProps) {
  const { connections, addConnection, updateConnection, logActivity } = useDashboard();
  const existing = editId ? connections.find((c) => c.id === editId) : null;

  const [name, setName] = useState("");
  // Tracks pointer-down origin so text-selection drags that end on the
  // backdrop don't close the modal and discard the form.
  const backdropPressRef = useRef<EventTarget | null>(null);
  const [type, setType] = useState<ProviderType>("openai-compat");
  const [baseUrl, setBaseUrl] = useState("http://localhost:8080");
  const [apiKeyRef, setApiKeyRef] = useState("");
  const [category, setCategory] = useState<ConnectionCategory>("local-engine");
  const [webUiUrl, setWebUiUrl] = useState("");
  const [icon, setIcon] = useState("");
  const [memoryType, setMemoryType] = useState("");
  const [endpointDrafts, setEndpointDrafts] = useState<EndpointDraft[]>([]);
  const [cardMetrics, setCardMetrics] = useState<CardMetricsConfig>({});
  const [probeFields, setProbeFields] = useState<ProbeField[]>([]);
  const [probing, setProbing] = useState(false);
  const [probeOk, setProbeOk] = useState(false);
  const [probeLatency, setProbeLatency] = useState<number | null>(null);
  const [probeError, setProbeError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Reset form when modal opens
  useEffect(() => {
    if (open) {
      setName(existing?.name ?? "");
      setType(existing?.type ?? "openai-compat");
      setBaseUrl(existing?.baseUrl ?? "http://localhost:8080");
      setApiKeyRef(existing?.apiKeyRef ?? "");
      setCategory(existing?.category ?? "local-engine");
      setWebUiUrl(existing?.webUiUrl ?? "");
      setIcon(existing?.icon ?? "");
      setMemoryType(existing?.memoryType ?? "");
      // Custom JSON: restore saved metric mapping and auto-probe so the
      // picker is populated on edit
      setCardMetrics(existing?.type === "custom-json" ? (existing.cardMetrics ?? {}) : {});
      setProbeFields([]);
      setProbeOk(false);
      setProbeLatency(null);
      setProbeError(null);
      if (existing?.type === "custom-json" && existing.baseUrl) {
        void runProbe(existing.baseUrl, existing.apiKeyRef ?? "");
      }
      // Pre-populate the endpoints editor; fall back to parsing a legacy
      // baseUrl into a single row for older services connections.
      if (existing?.type === "services" && (existing.endpoints?.length ?? 0) > 0) {
        setEndpointDrafts(
          existing.endpoints!.map((ep) => ({
            id: ep.id,
            name: ep.name,
            protocol: ep.protocol,
            host: ep.host,
            port: String(ep.port),
            path: ep.path ?? "/",
          })),
        );
      } else if (existing?.type === "services" && existing.baseUrl) {
        try {
          const u = new URL(existing.baseUrl);
          setEndpointDrafts([
            {
              ...newEndpointDraft(),
              protocol: u.protocol === "https:" ? "https" : "http",
              host: u.hostname,
              port: u.port || (u.protocol === "https:" ? "443" : "80"),
              path: u.pathname && u.pathname !== "/" ? u.pathname : "/",
            },
          ]);
        } catch {
          setEndpointDrafts([]);
        }
      } else {
        setEndpointDrafts([]);
      }
      setSaving(false);
      setError(null);
    }
  }, [open, existing]);

  if (!open) return null;

  const isServices = type === "services";
  const isCustomJson = type === "custom-json";

  const runProbe = async (url?: string, key?: string) => {
    const target = (url ?? baseUrl).trim();
    if (!target) {
      setProbeError("Enter an endpoint URL first");
      return;
    }
    setProbing(true);
    setProbeError(null);
    setProbeOk(false);
    try {
      const res = await fetch("/api/probe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ url: target, apiKey: key || undefined }),
      });
      const json = (await res.json()) as {
        ok: boolean;
        latencyMs: number;
        fields?: ProbeField[];
        error?: string;
      };
      if (json.ok && json.fields) {
        setProbeFields(json.fields);
        setProbeLatency(json.latencyMs);
        setProbeOk(true);
      } else {
        setProbeFields([]);
        setProbeError(json.error ?? "Probe failed");
      }
    } catch {
      setProbeError("Probe request failed");
    } finally {
      setProbing(false);
    }
  };

  const handlePresetChange = (presetType: ProviderType) => {
    setType(presetType);
    const preset = PROVIDER_PRESETS.find((p) => p.type === presetType);
    if (preset) {
      setBaseUrl(preset.defaultUrl);
      setCategory(preset.category);
    }
    if (presetType === "services" && !existing) {
      // Start fresh with one empty row when switching into watchlist mode
      setEndpointDrafts([newEndpointDraft()]);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setError(null);

    try {
      let endpointsPayload: ReturnType<typeof draftsToEndpoints> | undefined;
      if (isServices) {
        endpointsPayload = draftsToEndpoints(endpointDrafts);
        if (typeof endpointsPayload === "string") {
          setError(endpointsPayload);
          setSaving(false);
          return;
        }
      }

      const data = {
        name,
        type,
        // Services watchlists are endpoint-driven; baseUrl stays optional
        baseUrl: isServices ? "" : baseUrl,
        apiKeyRef: apiKeyRef || null,
        category,
        webUiUrl: webUiUrl || null,
        icon: icon.trim() || null,
        ...(type === "proxmox" && { memoryType: memoryType.trim() || null }),
        ...(isServices && { endpoints: endpointsPayload }),
        ...(isCustomJson && {
          cardMetrics: {
            ...cardMetrics,
            stats: (cardMetrics.stats ?? []).filter((s) => s.path && s.path.length > 0),
          },
        }),
      };

      if (existing) {
        await updateConnection(existing.id, data);
        logActivity({
          category: "system",
          connectionId: existing.id,
          nodeLabel: name || existing.name,
          message: "Connection updated",
        });
      } else {
        await addConnection(data);
        logActivity({
          category: "system",
          connectionId: null,
          nodeLabel: name,
          message: "Connection added to stack",
        });
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to save");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      {/* Backdrop (z above the DetailsDrawer at z-50 so the edit modal
          opened from the drawer is never hidden behind it) */}
      <div
        className="fixed inset-0 bg-black/50 z-[60] modal-backdrop flex items-center justify-center"
        onMouseDown={(e) => {
          backdropPressRef.current = e.target;
        }}
        onClick={(e) => {
          // Only close if both press and release happened on the backdrop
          // itself — never when a drag-selection started inside the modal.
          if (backdropPressRef.current === e.target && e.target === e.currentTarget) {
            onClose();
          }
          backdropPressRef.current = null;
        }}
      >
        {/* Modal */}
        <div
          className={`surface-panel-elevated w-full mx-4 modal-content ${
            isServices ? "max-w-2xl" : "max-w-md"
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Header */}
          <div className="flex items-center justify-between px-5 py-4 border-b border-white/[0.06]">
            <h2 className="text-sm font-semibold text-gray-200">
              {existing ? "Edit Connection" : "Add Connection"}
            </h2>
            <button
              onClick={onClose}
              className="p-1.5 rounded-md hover:bg-white/[0.06] text-gray-400 transition-colors"
            >
              <X size={16} />
            </button>
          </div>

          {/* Form */}
          <form onSubmit={handleSubmit} className="p-5 flex flex-col gap-4">
            {/* Provider preset */}
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1.5">
                Provider Preset
              </label>
              <select
                value={type}
                onChange={(e) => handlePresetChange(e.target.value as ProviderType)}
                className="w-full px-3 py-2 rounded-md bg-white/[0.04] border border-white/[0.08] text-sm text-gray-200 focus:outline-none focus:border-cyan/40"
              >
                {PROVIDER_PRESETS.map((p) => (
                  <option key={p.type} value={p.type}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Name */}
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1.5">
                Display Name
              </label>
              <input
                type="text"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="My Local Engine"
                required
                className="w-full px-3 py-2 rounded-md bg-white/[0.04] border border-white/[0.08] text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-cyan/40"
              />
            </div>

            {/* Inline endpoints editor (services watchlists only) */}
            {isServices && (
              <EndpointsEditor
                endpoints={endpointDrafts}
                onChange={setEndpointDrafts}
              />
            )}

            {/* Custom JSON endpoint flow: URL + key + probe + metric picker */}
            {isCustomJson && (
              <>
                <div>
                  <label className="block text-xs font-medium text-gray-400 mb-1.5">
                    Endpoint URL
                  </label>
                  <input
                    type="url"
                    value={baseUrl}
                    onChange={(e) => setBaseUrl(e.target.value)}
                    placeholder="http://192.168.188.50:8080/status"
                    required
                    className="w-full px-3 py-2 rounded-md bg-white/[0.04] border border-white/[0.08] text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-cyan/40 telemetry"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-gray-400 mb-1.5">
                    API Key / Bearer Token (optional)
                  </label>
                  <input
                    type="text"
                    value={apiKeyRef}
                    onChange={(e) => setApiKeyRef(e.target.value)}
                    placeholder="env:MY_API_KEY or raw token"
                    className="w-full px-3 py-2 rounded-md bg-white/[0.04] border border-white/[0.08] text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-cyan/40 telemetry"
                  />
                  <p className="text-[10px] text-gray-600 mt-1">
                    Prefer "env:VAR_NAME" to keep secrets out of connections.json.
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() => void runProbe()}
                    disabled={probing}
                    className="px-3 py-1.5 rounded-md text-xs font-medium bg-cyan/10 text-cyan hover:bg-cyan/20 disabled:opacity-50 transition-colors"
                  >
                    {probing ? "Probing…" : "Probe Endpoint"}
                  </button>
                  <ProbeStatusNote
                    probing={probing}
                    ok={probeOk}
                    latencyMs={probeLatency}
                    error={probeError}
                    fieldCount={probeFields.length}
                  />
                </div>
                {probeOk && probeFields.length > 0 && (
                  <CardMetricPicker
                    fields={probeFields}
                    value={cardMetrics}
                    onChange={setCardMetrics}
                  />
                )}
              </>
            )}

            {/* Base URL (hidden for services — endpoints replace it;
                custom-json renders its own labeled URL field above) */}
            {!isServices && !isCustomJson && (
              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5">
                  Base URL
                </label>
                <input
                  type="url"
                  value={baseUrl}
                  onChange={(e) => setBaseUrl(e.target.value)}
                  placeholder="http://localhost:8080"
                  required
                  className="w-full px-3 py-2 rounded-md bg-white/[0.04] border border-white/[0.08] text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-cyan/40 telemetry"
                />
              </div>
            )}

            {/* API Key Ref (hidden for services; custom-json has its own above) */}
            {!isServices && !isCustomJson && (
              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5">
                  API Key (env var reference)
                </label>
                <input
                  type="text"
                  value={apiKeyRef}
                  onChange={(e) => setApiKeyRef(e.target.value)}
                  placeholder="env:MY_API_KEY"
                  className="w-full px-3 py-2 rounded-md bg-white/[0.04] border border-white/[0.08] text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-cyan/40 telemetry"
                />
                <p className="text-[10px] text-gray-600 mt-1">
                  {type === "proxmox"
                    ? 'Format: env:PROXMOX_TOKEN — token value as user@realm!tokenid=secret'
                    : 'Use "env:VAR_NAME" to reference an environment variable'}
                </p>
              </div>
            )}

            {/* Web UI URL (hidden for services) */}
            {!isServices && (
              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5">
                  Web UI URL (optional)
                </label>
                <input
                  type="url"
                  value={webUiUrl}
                  onChange={(e) => setWebUiUrl(e.target.value)}
                  placeholder="http://localhost:3000"
                  className="w-full px-3 py-2 rounded-md bg-white/[0.04] border border-white/[0.08] text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-cyan/40 telemetry"
                />
              </div>
            )}

            {/* Icon override (auto favicon / brand slug / image URL) */}
            <div>
              <label className="block text-xs font-medium text-gray-400 mb-1.5">
                Icon (optional)
              </label>
              <input
                type="text"
                value={icon}
                onChange={(e) => setIcon(e.target.value)}
                placeholder='Auto favicon, or slug like "nvidia" / "proxmox" / image URL'
                className="w-full px-3 py-2 rounded-md bg-white/[0.04] border border-white/[0.08] text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-cyan/40"
              />
              <p className="text-[10px] text-gray-600 mt-1">
                {isServices
                  ? "Optional header icon — leave empty to use the watchlist glyph."
                  : "Leave empty to auto-fetch the favicon, or use a dashboard-icons slug."}
              </p>
            </div>

            {/* Memory Type (Proxmox display label) */}
            {type === "proxmox" && (
              <div>
                <label className="block text-xs font-medium text-gray-400 mb-1.5">
                  Memory Type (optional)
                </label>
                <input
                  type="text"
                  value={memoryType}
                  onChange={(e) => setMemoryType(e.target.value)}
                  placeholder="DDR4 ECC"
                  className="w-full px-3 py-2 rounded-md bg-white/[0.04] border border-white/[0.08] text-sm text-gray-200 placeholder-gray-600 focus:outline-none focus:border-cyan/40"
                />
                <p className="text-[10px] text-gray-600 mt-1">
                  Display label shown next to the MEMORY bar on the host card.
                </p>
              </div>
            )}

            {/* Error */}
            {error && (
              <div className="text-xs text-rose bg-rose/10 border border-rose/20 rounded-md px-3 py-2">
                {error}
              </div>
            )}

            {/* Actions */}
            <div className="flex items-center gap-3 pt-2">
              <button
                type="submit"
                disabled={saving}
                className="px-4 py-2 rounded-md text-sm font-medium bg-cyan/10 text-cyan hover:bg-cyan/20 disabled:opacity-50 transition-colors"
              >
                {saving ? "Saving…" : existing ? "Update" : "Add Connection"}
              </button>
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2 rounded-md text-sm font-medium text-gray-400 hover:text-gray-300 transition-colors"
              >
                Cancel
              </button>
            </div>
          </form>
        </div>
      </div>
    </>
  );
}