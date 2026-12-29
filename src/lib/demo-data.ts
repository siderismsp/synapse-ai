import type { StatusResponse, ProviderStatusResult, LatencySeed, MaskedConnection } from "./types";

/**
 * Pre-seeded latency histories for Demo Mode (15 points per node).
 * These make sparklines look realistic immediately on toggle.
 */
export const DEMO_LATENCY_SEEDS: LatencySeed[] = [
  { connectionId: "strata-local", values: [14, 16, 13, 15, 18, 12, 17, 14, 16, 19, 13, 15, 14, 16, 15] },
  { connectionId: "ollama-primary", values: [6, 7, 5, 8, 6, 7, 5, 9, 6, 7, 5, 6, 8, 7, 6] },
  { connectionId: "openrouter-cloud", values: [52, 68, 45, 73, 58, 49, 62, 55, 71, 48, 65, 53, 59, 47, 61] },
  { connectionId: "hermes-gateway", values: [9, 11, 8, 12, 10, 9, 11, 8, 13, 10, 9, 11, 8, 10, 9] },
  { connectionId: "hindsight-memory", values: [7, 8, 6, 9, 7, 8, 6, 10, 7, 8, 6, 7, 9, 8, 7] },
  { connectionId: "gpu-node-0", values: [3, 4, 3, 5, 3, 4, 3, 4, 5, 3, 4, 3, 4, 5, 3] },
  { connectionId: "vault-proxmox", values: [22, 25, 19, 31, 28, 24, 21, 27, 33, 26, 23, 20, 29, 25, 24] },
  { connectionId: "network-services", values: [12, 15, 11, 18, 13, 14, 16, 12, 21, 15, 13, 12, 17, 14, 13] },
];

/**
 * Generates realistic mock telemetry for Demo Mode.
 * Produces varied but plausible data for each provider type.
 */
export function generateDemoStatus(): StatusResponse {
  const now = new Date().toISOString();

  const nodes: ProviderStatusResult[] = [
    {
      connectionId: "strata-local",
      status: "online",
      latencyMs: 12 + Math.random() * 8,
      timestamp: now,
      loadedModels: [
        { id: "strata-qwen3-30b", contextLength: 32768, modalities: ["text"] },
        { id: "strata-llama-3.1-8b", contextLength: 131072, modalities: ["text"] },
      ],
      totalModelsInstalled: 4,
      rawPayload: { object: "list", version: "0.9.2" },
    },
    {
      connectionId: "ollama-primary",
      status: "online",
      latencyMs: 5 + Math.random() * 4,
      timestamp: now,
      loadedModels: [
        {
          id: "llama3.1:8b",
          sizeVram: 4.7 * 1024 * 1024 * 1024,
          size: 4.9 * 1024 * 1024 * 1024,
        },
        {
          id: "mistral:7b",
          sizeVram: 4.1 * 1024 * 1024 * 1024,
          size: 4.2 * 1024 * 1024 * 1024,
        },
      ],
      totalModelsInstalled: 12,
    },
    {
      connectionId: "openrouter-cloud",
      status: "online",
      latencyMs: 45 + Math.random() * 30,
      timestamp: now,
      credits: {
        totalCredits: 50,
        totalUsage: 12.47,
        balance: 37.53,
        usage: 12.47,
        usageDaily: 0.83,
        usageWeekly: 4.21,
        usageMonthly: 12.47,
        limit: 100,
        limitRemaining: 87.53,
      },
    },
    {
      connectionId: "hermes-gateway",
      status: "online",
      latencyMs: 8 + Math.random() * 5,
      timestamp: now,
      activeSessions: 3,
      gatewayStatus: "running",
      hermes: {
        version: "1.0.7",
        releaseDate: "2025-11-18",
        overall: "ok",
        gatewayState: "running",
        platforms: { configured: 2, connected: 2 },
        recentErrors: 0,
        components: [
          { name: "gateway", status: "ok" },
          { name: "dashboard", status: "ok" },
          { name: "storage", status: "ok" },
          { name: "platforms", status: "ok" },
        ],
      },
      rawPayload: {
        _endpoint: "/api/status",
        _version: "1.0.7",
        _platforms: { configured: 2, connected: 2 },
        components: {
          gateway: { state: "ok" },
          dashboard: { state: "ok", recent_unhandled_errors: 0 },
          storage: { state: "ok" },
          platforms: { state: "ok", configured: 2, connected: 2 },
        },
      },
    },
    {
      connectionId: "hindsight-memory",
      status: "online",
      latencyMs: 6 + Math.random() * 4,
      timestamp: now,
      banks: ["work", "personal", "project-alpha"],
      memoryHealth: "healthy",
    },
    {
      connectionId: "gpu-node-0",
      status: "online",
      latencyMs: 3 + Math.random() * 2,
      timestamp: now,
      gpus: [
        {
          index: 0,
          name: "NVIDIA GeForce RTX 4090",
          utilizationPct: 67 + Math.floor(Math.random() * 20),
          vramUsedMb: 18432 + Math.floor(Math.random() * 2048),
          vramTotalMb: 24576,
          tempC: 62 + Math.floor(Math.random() * 12),
          powerW: 285 + Math.floor(Math.random() * 80),
          powerLimitW: 450,
          fanPct: 45 + Math.floor(Math.random() * 20),
          processes: [
            { pid: 4821, name: "llama-server", vramMb: 12288 },
            { pid: 7392, name: "python.exe", vramMb: 4096 },
            { pid: 9104, name: "comfyui", vramMb: 2560 },
          ],
        },
        {
          index: 1,
          name: "NVIDIA GeForce RTX 4090",
          utilizationPct: 34 + Math.floor(Math.random() * 15),
          vramUsedMb: 8192 + Math.floor(Math.random() * 1024),
          vramTotalMb: 24576,
          tempC: 55 + Math.floor(Math.random() * 8),
          powerW: 180 + Math.floor(Math.random() * 50),
          powerLimitW: 450,
          fanPct: 32 + Math.floor(Math.random() * 12),
          processes: [
            { pid: 1156, name: "ollama", vramMb: 6144 },
            { pid: 3847, name: "vllm", vramMb: 2048 },
          ],
        },
      ],
    },
    {
      connectionId: "vault-proxmox",
      status: "online",
      latencyMs: 20 + Math.random() * 10,
      timestamp: now,
      proxmox: {
        nodeName: "vault",
        cpuPercent: 22 + Math.floor(Math.random() * 12),
        memUsedGb: 41.2,
        memTotalGb: 64,
        memPercent: 64,
        uptimeSeconds: 18 * 86400 + 7 * 3600,
        cpuModel: "Intel Xeon E5-2650 v4 @ 2.20GHz",
        cpuCores: 14,
        cpuThreads: 28,
        cpuSockets: 2,
        vms: [
          { vmid: 101, name: "strata-llm", status: "running", cpu: 0.18, mem: 12.8 * 1024 ** 3, maxmem: 16 * 1024 ** 3, type: "vm" },
          { vmid: 102, name: "hindsight-db", status: "running", cpu: 0.04, mem: 3.2 * 1024 ** 3, maxmem: 8 * 1024 ** 3, type: "vm" },
          { vmid: 105, name: "media-backup", status: "stopped", cpu: 0, mem: 0, maxmem: 4 * 1024 ** 3, type: "vm" },
        ],
        lxcs: [
          { vmid: 201, name: "synapse", status: "running", cpu: 0.02, mem: 0.9 * 1024 ** 3, maxmem: 2 * 1024 ** 3, type: "ct" },
          { vmid: 202, name: "pihole", status: "running", cpu: 0.01, mem: 0.3 * 1024 ** 3, maxmem: 1 * 1024 ** 3, type: "ct" },
          { vmid: 203, name: "n8n", status: "running", cpu: 0.05, mem: 1.1 * 1024 ** 3, maxmem: 2 * 1024 ** 3, type: "ct" },
          { vmid: 204, name: "frigate-cam", status: "running", cpu: 0.31, mem: 2.4 * 1024 ** 3, maxmem: 4 * 1024 ** 3, type: "ct" },
        ],
      },
    },
    {
      connectionId: "network-services",
      status: "online",
      latencyMs: 12 + Math.random() * 8,
      timestamp: now,
      services: {
        endpoints: [
          { id: "ep-openwebui", name: "Open WebUI", status: "green", latencyMs: 23, statusCode: 200, checkedAt: now },
          { id: "ep-n8n", name: "n8n", status: "green", latencyMs: 11, statusCode: 200, checkedAt: now },
          { id: "ep-frigate", name: "Frigate NVR", status: "green", latencyMs: 18, statusCode: 200, checkedAt: now },
          { id: "ep-searxng", name: "SearXNG", status: "green", latencyMs: 21, statusCode: 200, checkedAt: now },
          { id: "ep-homeassistant", name: "Home Assistant", status: "yellow", latencyMs: 640, statusCode: 200, checkedAt: now },
          { id: "ep-plex", name: "Plex", status: "green", latencyMs: 15, statusCode: 200, checkedAt: now },
        ],
      },
    },
  ];

  const onlineNodes = nodes.filter((n) => n.status === "online").length;
  let totalLoadedModels = 0;
  let totalVramBytes = 0;
  let cloudBalance: number | undefined;

  for (const node of nodes) {
    if (node.loadedModels) {
      totalLoadedModels += node.loadedModels.length;
      for (const model of node.loadedModels) {
        if (model.sizeVram) totalVramBytes += model.sizeVram;
      }
    }
    if (node.credits?.balance != null) cloudBalance = node.credits.balance;
  }

  return {
    nodes,
    summary: {
      totalNodes: nodes.length,
      onlineNodes,
      degradedNodes: 0,
      offlineNodes: 0,
      totalLoadedModels,
      totalVramBytes,
      cloudBalance,
    },
  };
}

/**
 * Generates a mock inference test result for Demo Mode.
 */
export function generateDemoInferenceResult(connectionId: string) {
  return {
    success: true,
    connectionId,
    model: "demo-model",
    ttftMs: 42 + Math.floor(Math.random() * 30),
    tokensPerSec: 28 + Math.floor(Math.random() * 15),
    totalTokens: 16,
    responseText:
      "This is a demo response from Synapse. All telemetry shown here is simulated for preview purposes.",
  };
}

/**
 * Full set of 6 demo connections used when Demo Mode is active.
 * These ensure the ServiceGrid and TopologyMap always render all demo nodes
 * regardless of what is in data/connections.json.
 */
export const DEMO_CONNECTIONS: MaskedConnection[] = [
  {
    id: "strata-local",
    name: "Strata (Local Engine)",
    type: "openai-compat",
    baseUrl: "http://localhost:8080",
    apiKeyRef: "env:STRATA_API_KEY",
    enabled: true,
    category: "local-engine",
    webUiUrl: null,
    connectsTo: ["ollama-primary", "openrouter-cloud"],
    meta: { description: "Primary local inference engine" },
    apiKeyDisplay: "env:STRATA_API_KEY",
  },
  {
    id: "ollama-primary",
    name: "Ollama",
    type: "ollama",
    baseUrl: "http://localhost:11434",
    apiKeyRef: null,
    enabled: true,
    category: "local-engine",
    webUiUrl: null,
    connectsTo: ["strata-local"],
    meta: { description: "Local model runtime with VRAM tracking" },
    apiKeyDisplay: "none",
  },
  {
    id: "openrouter-cloud",
    name: "OpenRouter",
    type: "openrouter",
    baseUrl: "https://openrouter.ai/api/v1",
    apiKeyRef: "env:OPENROUTER_API_KEY",
    enabled: true,
    category: "cloud-router",
    webUiUrl: "https://openrouter.ai",
    connectsTo: [],
    meta: { description: "Cloud model router with credit tracking" },
    apiKeyDisplay: "env:OPENROUTER_API_KEY",
  },
  {
    id: "hermes-gateway",
    name: "Hermes Agent Gateway",
    type: "hermes",
    baseUrl: "http://localhost:3100",
    apiKeyRef: "env:HERMES_API_KEY",
    enabled: true,
    category: "agent",
    webUiUrl: null,
    connectsTo: ["strata-local", "hindsight-memory"],
    meta: { description: "Agent orchestration gateway" },
    apiKeyDisplay: "env:HERMES_API_KEY",
  },
  {
    id: "hindsight-memory",
    name: "Hindsight Memory",
    type: "hindsight",
    baseUrl: "http://localhost:8181",
    apiKeyRef: null,
    enabled: true,
    category: "memory",
    webUiUrl: "http://localhost:8181/dashboard",
    connectsTo: [],
    meta: { description: "Long-term memory store for agents" },
    apiKeyDisplay: "none",
  },
  {
    id: "gpu-node-0",
    name: "GPU Node (RTX 4090)",
    type: "gpu-node",
    baseUrl: "http://localhost:9401",
    apiKeyRef: null,
    enabled: true,
    category: "gpu",
    webUiUrl: null,
    connectsTo: ["strata-local", "ollama-primary"],
    meta: { description: "Local GPU monitoring via gpu-agent.py" },
    apiKeyDisplay: "none",
  },
  {
    id: "vault-proxmox",
    name: "VAULT (Proxmox)",
    type: "proxmox",
    baseUrl: "https://192.168.188.188:8006",
    apiKeyRef: "env:PROXMOX_TOKEN",
    enabled: true,
    category: "server",
    webUiUrl: "https://192.168.188.188:8006",
    connectsTo: ["strata-local", "hindsight-memory"],
    memoryType: "DDR4 ECC",
    meta: { description: "Proxmox VE homelab hypervisor" },
    apiKeyDisplay: "env:PROXMOX_TOKEN",
  },
  {
    id: "network-services",
    name: "Network Services",
    type: "services",
    baseUrl: "",
    apiKeyRef: null,
    enabled: true,
    category: "generic",
    webUiUrl: null,
    connectsTo: [],
    endpoints: [
      { id: "ep-openwebui", name: "Open WebUI", protocol: "http", host: "192.168.188.70", port: 3010, path: "/" },
      { id: "ep-n8n", name: "n8n", protocol: "http", host: "192.168.188.70", port: 5678, path: "/" },
      { id: "ep-frigate", name: "Frigate NVR", protocol: "http", host: "192.168.188.90", port: 8971, path: "/" },
      { id: "ep-searxng", name: "SearXNG", protocol: "http", host: "192.168.188.80", port: 8080, path: "/" },
      { id: "ep-homeassistant", name: "Home Assistant", protocol: "http", host: "192.168.188.99", port: 8123, path: "/", slowThresholdMs: 500 },
      { id: "ep-plex", name: "Plex", protocol: "http", host: "192.168.188.101", port: 32400, path: "/" },
    ],
    meta: { description: "Self-hosted service watchlist" },
    apiKeyDisplay: "none",
  },
];