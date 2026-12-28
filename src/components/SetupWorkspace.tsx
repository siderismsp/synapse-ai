"use client";

import { useState } from "react";
import { useDashboard } from "./DashboardProvider";
import Image from "next/image";
import {
  Plug,
  Plus,
  Loader2,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Pencil,
  Trash2,
  Rocket,
  Activity,
  ExternalLink,
  Sparkles,
} from "lucide-react";
import type {
  ProviderType,
  ConnectionCategory,
  MaskedConnection,
  ServiceEndpoint,
} from "@/lib/types";
import {
  EndpointsEditor,
  newEndpointDraft,
  draftsToEndpoints,
} from "./EndpointsEditor";
import type { EndpointDraft } from "./EndpointsEditor";
import type { TestConnectionResponse } from "@/app/api/test-connection/route";

// --- Provider presets (mirrors ConnectionModal) ---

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

const TYPE_BADGE: Record<ProviderType, string> = {
  "openai-compat": "text-cyan border-cyan/30 bg-cyan/10",
  ollama: "text-cyan border-cyan/30 bg-cyan/10",
  openrouter: "text-violet border-violet/30 bg-violet/10",
  hermes: "text-indigo border-indigo/30 bg-indigo/10",
  hindsight: "text-indigo border-indigo/30 bg-indigo/10",
  "gpu-node": "text-emerald border-emerald/30 bg-emerald/10",
  proxmox: "text-amber border-amber/30 bg-amber/10",
  services: "text-[#38BDF8] border-[#38BDF8]/30 bg-[#38BDF8]/10",
  "custom-json": "text-gray-300 border-white/15 bg-white/[0.05]",
  generic: "text-gray-400 border-white/10 bg-white/[0.04]",
};

interface ProbeState {
  [connectionId: string]: TestConnectionResponse | "testing" | undefined;
}

interface SetupWorkspaceProps {
  onExit: () => void;
  onEdit: (id: string) => void;
}

export function SetupWorkspace({ onExit, onEdit }: SetupWorkspaceProps) {
  const {
    connections,
    addConnection,
    deleteConnection,
    toggleDemoMode,
    demoMode,
    status,
    refresh,
  } = useDashboard();

  // --- Form state ---
  const [name, setName] = useState("");
  const [type, setType] = useState<ProviderType>("openai-compat");
  const [baseUrl, setBaseUrl] = useState("http://localhost:8080");
  const [apiKeyRef, setApiKeyRef] = useState("");
  const [webUiUrl, setWebUiUrl] = useState("");
  const [memoryType, setMemoryType] = useState("");
  const [endpointDrafts, setEndpointDrafts] = useState<EndpointDraft[]>([]);
  const [category, setCategory] = useState<ConnectionCategory>("local-engine");

  const [testing, setTesting] = useState(false);
  const [formTest, setFormTest] = useState<TestConnectionResponse | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // --- Sidebar probe state (per saved connection) ---
  const [probes, setProbes] = useState<ProbeState>({});
  const [testingAll, setTestingAll] = useState(false);
  const [seeding, setSeeding] = useState(false);
  const [seedError, setSeedError] = useState<string | null>(null);

  const nodeStatusFor = (id: string) =>
    status?.nodes.find((n) => n.connectionId === id);

  const handlePresetChange = (presetType: ProviderType) => {
    setType(presetType);
    const preset = PROVIDER_PRESETS.find((p) => p.type === presetType);
    if (preset) {
      setBaseUrl(preset.defaultUrl);
      setCategory(preset.category);
    }
    if (presetType === "services") {
      setEndpointDrafts([newEndpointDraft()]);
    }
    setFormTest(null);
  };

  const testFormConnection = async (): Promise<TestConnectionResponse | null> => {
    setTesting(true);
    setFormTest(null);
    setFormError(null);
    try {
      const res = await fetch("/api/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name,
          type,
          baseUrl: type === "services" ? "" : baseUrl,
          apiKeyRef: apiKeyRef || null,
          category,
          ...(type === "services" && {
            endpoints: (() => {
              const c = draftsToEndpoints(endpointDrafts);
              return Array.isArray(c) ? c : [];
            })(),
          }),
        }),
      });
      const result: TestConnectionResponse = await res.json();
      setFormTest(result);
      return result;
    } catch (err) {
      const result: TestConnectionResponse = {
        ok: false,
        latencyMs: 0,
        error: err instanceof Error ? err.message : "Request failed",
      };
      setFormTest(result);
      return result;
    } finally {
      setTesting(false);
    }
  };

  const handleAdd = async () => {
    if (!name.trim()) {
      setFormError("Display name is required");
      return;
    }
    let endpointsPayload: ServiceEndpoint[] | undefined;
    if (type === "services") {
      const converted = draftsToEndpoints(endpointDrafts);
      if (typeof converted === "string") {
        setFormError(converted);
        return;
      }
      endpointsPayload = converted;
    }
    setSaving(true);
    setFormError(null);
    try {
      await addConnection({
        name: name.trim(),
        type,
        // Services watchlists are endpoint-driven; baseUrl stays optional
        baseUrl: type === "services" ? "" : baseUrl,
        apiKeyRef: apiKeyRef || null,
        category,
        webUiUrl: webUiUrl || null,
        ...(type === "proxmox" && { memoryType: memoryType.trim() || null }),
        ...(type === "services" && { endpoints: endpointsPayload }),
      });
      // Reset form for the next connection
      setName("");
      setApiKeyRef("");
      setWebUiUrl("");
      setMemoryType("");
      setEndpointDrafts(type === "services" ? [newEndpointDraft()] : []);
      setFormTest(null);
    } catch (err) {
      setFormError(
        err instanceof Error ? err.message : "Failed to add connection",
      );
    } finally {
      setSaving(false);
    }
  };

  const probeConnection = async (conn: MaskedConnection) => {
    setProbes((prev) => ({ ...prev, [conn.id]: "testing" }));
    try {
      const res = await fetch("/api/test-connection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: conn.name,
          type: conn.type,
          baseUrl: conn.baseUrl,
          apiKeyRef: conn.apiKeyRef ?? null,
          category: conn.category,
          ...(conn.type === "services" && { endpoints: conn.endpoints ?? [] }),
        }),
      });
      const result: TestConnectionResponse = await res.json();
      setProbes((prev) => ({ ...prev, [conn.id]: result }));
    } catch (err) {
      setProbes((prev) => ({
        ...prev,
        [conn.id]: {
          ok: false,
          latencyMs: 0,
          error: err instanceof Error ? err.message : "Request failed",
        },
      }));
    }
  };

  const testAll = async () => {
    setTestingAll(true);
    // Sequential so per-connection results are easy to attribute
    for (const conn of connections) {
      await probeConnection(conn);
    }
    setTestingAll(false);
  };

  const loadExampleStack = async () => {
    setSeeding(true);
    setSeedError(null);
    try {
      const res = await fetch("/api/connections/seed", { method: "POST" });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error ?? `Request failed (${res.status})`);
      }
      // Refresh dashboard state so the sidebar picks up the seeded stack
      await refresh();
    } catch (err) {
      setSeedError(err instanceof Error ? err.message : "Failed to load examples");
    } finally {
      setSeeding(false);
    }
  };

  const nodeCount = connections.length;
  const onlineCount = status?.summary.onlineNodes ?? 0;

  return (
    <div className="min-h-screen dot-grid flex flex-col">
      {/* Header */}
      <header className="sticky top-0 z-30 bg-[#090B10]/80 backdrop-blur-sm border-b border-white/[0.06]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex items-center justify-between h-14">
          <div className="flex items-center gap-3">
            <Image
              src="/logo.png"
              alt="Synapse"
              width={480}
              height={241}
              priority
              className="h-9 w-auto"
            />
            <span className="text-[10px] text-gray-600 hidden md:inline">
              Initial Setup
            </span>
          </div>
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs text-gray-500">
            <Plug size={13} />
            Connect your AI stack
          </div>
        </div>
      </header>

      {/* Two-column body */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 py-6 flex flex-col lg:flex-row gap-5">
        {/* --- Left column: connection form --- */}
        <div className="lg:w-[55%] surface-panel p-5 flex flex-col gap-4">
          <div>
            <h2 className="text-sm font-semibold text-gray-200">Add a Connection</h2>
            <p className="text-xs text-gray-500 mt-1">
              Point Synapse at any service in your stack — local engines, cloud
              routers, agents, memory stores, or GPU hosts. Test first, add when
              green.
            </p>
          </div>

          {/* Provider preset */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-gray-400">Provider Preset</label>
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

          {/* Display name */}
          <div className="flex flex-col gap-1.5">
            <label className="text-xs font-medium text-gray-400">Display Name</label>
            <input
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="My Local Engine"
              className="w-full px-3 py-2 rounded-md bg-white/[0.04] border border-white/[0.08] text-sm text-gray-200 placeholder:text-gray-600 focus:outline-none focus:border-cyan/40"
            />
          </div>

          {/* Inline endpoints editor (services watchlists only) */}
          {type === "services" && (
            <EndpointsEditor
              endpoints={endpointDrafts}
              onChange={setEndpointDrafts}
            />
          )}

          {/* Base URL (hidden for services — endpoints replace it) */}
          {type !== "services" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-gray-400">Base URL</label>
              <input
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder="http://localhost:8080"
                className="w-full px-3 py-2 rounded-md bg-white/[0.04] border border-white/[0.08] text-sm telemetry text-gray-200 placeholder:text-gray-600 focus:outline-none focus:border-cyan/40"
              />
              <p className="text-[10px] text-gray-600">
                Tip: when Synapse runs in Docker, use your host&apos;s LAN IP (e.g.
                <span className="telemetry"> http://192.168.1.10:11434</span>) instead
                of <span className="telemetry">localhost</span>.
              </p>
            </div>
          )}

          {/* API key (hidden for services) */}
          {type !== "services" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-gray-400">
                API Key (env var reference)
              </label>
              <input
                value={apiKeyRef}
                onChange={(e) => setApiKeyRef(e.target.value)}
                placeholder="env:MY_API_KEY"
                className="w-full px-3 py-2 rounded-md bg-white/[0.04] border border-white/[0.08] text-sm telemetry text-gray-200 placeholder:text-gray-600 focus:outline-none focus:border-cyan/40"
              />
              <p className="text-[10px] text-gray-600">
                {type === "proxmox"
                  ? "Format: env:PROXMOX_TOKEN — token value as user@realm!tokenid=secret"
                  : 'Use "env:VAR_NAME" to reference an environment variable — raw keys never reach the browser.'}
              </p>
            </div>
          )}

          {/* Web UI URL (hidden for services) */}
          {type !== "services" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-gray-400">
                Web UI URL (optional)
              </label>
              <input
                value={webUiUrl}
                onChange={(e) => setWebUiUrl(e.target.value)}
                placeholder="http://localhost:3000"
                className="w-full px-3 py-2 rounded-md bg-white/[0.04] border border-white/[0.08] text-sm telemetry text-gray-200 placeholder:text-gray-600 focus:outline-none focus:border-cyan/40"
              />
            </div>
          )}

          {/* Memory Type (Proxmox display label) */}
          {type === "proxmox" && (
            <div className="flex flex-col gap-1.5">
              <label className="text-xs font-medium text-gray-400">
                Memory Type (optional)
              </label>
              <input
                value={memoryType}
                onChange={(e) => setMemoryType(e.target.value)}
                placeholder="DDR4 ECC"
                className="w-full px-3 py-2 rounded-md bg-white/[0.04] border border-white/[0.08] text-sm text-gray-200 placeholder:text-gray-600 focus:outline-none focus:border-cyan/40"
              />
              <p className="text-[10px] text-gray-600">
                Display label shown next to the MEMORY bar on the host card.
              </p>
            </div>
          )}

          {/* Inline test status banner */}
          {testing && (
            <div className="flex items-center gap-2 px-3 py-2.5 rounded-md bg-white/[0.03] border border-white/[0.06] text-xs text-gray-400">
              <Loader2 size={13} className="animate-spin text-cyan" />
              Probing <span className="telemetry">{baseUrl}</span>…
            </div>
          )}
          {formTest && !testing && (
            <div
              className={`flex items-start gap-2 px-3 py-2.5 rounded-md border text-xs ${
                formTest.ok
                  ? "bg-emerald/10 border-emerald/25 text-emerald"
                  : "bg-rose/10 border-rose/25 text-rose"
              }`}
            >
              {formTest.ok ? (
                <CheckCircle2 size={13} className="shrink-0 mt-0.5" />
              ) : (
                <XCircle size={13} className="shrink-0 mt-0.5" />
              )}
              <div>
                {formTest.ok ? (
                  <span>
                    Reachable in{" "}
                    <span className="telemetry font-semibold">{formTest.latencyMs} ms</span>
                    {formTest.summary ? <> — {formTest.summary}</> : null}
                  </span>
                ) : (
                  <span className="break-all">{formTest.error}</span>
                )}
              </div>
            </div>
          )}
          {formError && (
            <div className="px-3 py-2.5 rounded-md bg-rose/10 border border-rose/25 text-xs text-rose">
              {formError}
            </div>
          )}

          {/* Actions */}
          <div className="flex items-center gap-2 mt-1">
            <button
              onClick={testFormConnection}
              disabled={testing}
              className="flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-medium bg-white/[0.05] text-gray-300 hover:bg-white/[0.08] disabled:opacity-50 transition-colors"
            >
              {testing ? <Loader2 size={14} className="animate-spin" /> : <Activity size={14} />}
              Test Connection
            </button>
            <button
              onClick={handleAdd}
              disabled={saving}
              className="flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-medium bg-cyan/10 text-cyan hover:bg-cyan/20 disabled:opacity-50 transition-colors"
            >
              <Plus size={14} />
              Add to Stack
            </button>
          </div>
        </div>

        {/* --- Right column: added connections sidebar --- */}
        <div className="lg:w-[45%] surface-panel p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-gray-200">
              Added Connections
              <span className="telemetry ml-2 text-gray-500">({nodeCount})</span>
            </h2>
            <button
              onClick={testAll}
              disabled={testingAll || nodeCount === 0}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs text-gray-400 hover:text-gray-200 hover:bg-white/[0.06] disabled:opacity-40 transition-colors"
              title="Re-test all connections"
            >
              {testingAll ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <RefreshCw size={12} />
              )}
              Test All
            </button>
          </div>

          {nodeCount === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center gap-4">
              <Plug size={22} className="text-gray-700" />
              <p className="text-xs text-gray-500">
                No connections yet.
                <br />
                Add your first service on the left.
              </p>
              <button
                onClick={loadExampleStack}
                disabled={seeding}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs text-gray-400 hover:text-gray-200 hover:bg-white/[0.06] disabled:opacity-40 border border-white/[0.08] transition-colors"
              >
                {seeding ? (
                  <Loader2 size={12} className="animate-spin" />
                ) : (
                  <Sparkles size={12} />
                )}
                Load Example Stack
              </button>
              {seedError && (
                <span className="text-[11px] text-rose">{seedError}</span>
              )}
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {connections.map((conn) => {
                const probe = probes[conn.id];
                const live = nodeStatusFor(conn.id);
                const isTesting = probe === "testing";
                const result = probe === "testing" ? undefined : probe;
                const online = live?.status === "online";
                const degraded = live?.status === "degraded";
                return (
                  <li
                    key={conn.id}
                    className="rounded-lg border border-white/[0.06] bg-white/[0.02] px-3.5 py-3"
                  >
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${
                          online
                            ? "bg-emerald led-pulse"
                            : degraded
                              ? "bg-amber led-pulse"
                              : "bg-rose"
                        }`}
                      />
                      <span className="text-sm font-medium text-gray-200 truncate">
                        {conn.name}
                      </span>
                      <span
                        className={`text-[10px] px-1.5 py-0.5 rounded border uppercase tracking-wide shrink-0 ${TYPE_BADGE[conn.type]}`}
                      >
                        {conn.type}
                      </span>
                      <span className="flex-1" />
                      {/* Quick actions */}
                      <button
                        onClick={() => probeConnection(conn)}
                        disabled={isTesting}
                        className="p-1.5 rounded-md text-gray-500 hover:text-cyan hover:bg-white/[0.06] disabled:opacity-40 transition-colors"
                        title="Re-test"
                      >
                        {isTesting ? (
                          <Loader2 size={13} className="animate-spin" />
                        ) : (
                          <RefreshCw size={13} />
                        )}
                      </button>
                      <button
                        onClick={() => onEdit(conn.id)}
                        className="p-1.5 rounded-md text-gray-500 hover:text-gray-200 hover:bg-white/[0.06] transition-colors"
                        title="Edit"
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        onClick={() => deleteConnection(conn.id)}
                        className="p-1.5 rounded-md text-gray-500 hover:text-rose hover:bg-white/[0.06] transition-colors"
                        title="Remove"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                    <div className="mt-1.5 flex items-center gap-3 text-[11px] text-gray-500">
                      <span className="telemetry truncate max-w-[55%]">
                        {conn.baseUrl}
                      </span>
                      {live && (
                        <span className="telemetry text-gray-400 shrink-0">
                          {Math.round(live.latencyMs)} ms
                        </span>
                      )}
                      {conn.webUiUrl && (
                        <a
                          href={conn.webUiUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-gray-500 hover:text-cyan transition-colors shrink-0"
                          title="Open Web UI"
                        >
                          <ExternalLink size={12} />
                        </a>
                      )}
                    </div>
                    {result && (
                      <div
                        className={`mt-2 text-[11px] px-2.5 py-1.5 rounded border ${
                          result.ok
                            ? "bg-emerald/10 border-emerald/20 text-emerald"
                            : "bg-rose/10 border-rose/20 text-rose"
                        }`}
                      >
                        {result.ok ? (
                          <span className="telemetry">
                            {result.latencyMs} ms
                            {result.summary ? <> — {result.summary}</> : null}
                          </span>
                        ) : (
                          <span className="break-all">{result.error}</span>
                        )}
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </main>

      {/* Bottom bar */}
      <footer className="sticky bottom-0 z-30 bg-[#090B10]/80 backdrop-blur-sm border-t border-white/[0.06]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-3.5 flex items-center justify-between gap-3">
          <span className="text-xs text-gray-500 hidden sm:block">
            {nodeCount === 0
              ? "Add at least one connection, or load Demo Mode to explore."
              : `${onlineCount} of ${nodeCount} node${nodeCount === 1 ? "" : "s"} online`}
          </span>
          <div className="flex items-center gap-2">
            <button
              onClick={() => {
                if (!demoMode) toggleDemoMode();
                onExit();
              }}
              className="flex items-center gap-1.5 px-4 py-2 rounded-md text-sm font-medium bg-violet/10 text-violet hover:bg-violet/20 transition-colors"
            >
              <Activity size={14} />
              Load Demo Mode
            </button>
            <button
              onClick={onExit}
              disabled={nodeCount === 0}
              className="flex items-center gap-1.5 px-5 py-2 rounded-md text-sm font-semibold bg-emerald/15 text-emerald border border-emerald/30 hover:bg-emerald/25 disabled:opacity-40 transition-colors"
            >
              <Rocket size={14} />
              Launch Dashboard ({nodeCount} node{nodeCount === 1 ? "" : "s"})
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}