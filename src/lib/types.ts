// =============================================================================
// Core Types — Local AI Control Center
// =============================================================================

// --- Connection Configuration (persisted in data/connections.json) ---

export type ProviderType =
  | "openai-compat"
  | "ollama"
  | "openrouter"
  | "hermes"
  | "hindsight"
  | "gpu-node"
  | "proxmox"
  | "services"
  | "custom-json"
  | "generic";

export type ConnectionCategory =
  | "local-engine"
  | "cloud-router"
  | "agent"
  | "memory"
  | "gpu"
  | "server"
  | "generic";

export interface ConnectionConfig {
  id: string;
  name: string;
  type: ProviderType;
  baseUrl: string;
  /** Either "env:VAR_NAME" to read from process.env, or null */
  apiKeyRef: string | null;
  enabled: boolean;
  category: ConnectionCategory;
  /** Optional URL to the provider's own web UI */
  webUiUrl: string | null;
  /** Optional card/watchlist icon: full URL or dashboard-icons slug */
  icon?: string | null;
  /** IDs of other connections this node connects to (for topology map) */
  connectsTo: string[];
  /** Saved topology editor coordinates (optional, set via /api/topology) */
  position?: { x: number; y: number };
  /** Optional display-only label (e.g. Proxmox host memory type like "DDR4 ECC") */
  memoryType?: string | null;
  /** Watchlist of HTTP(S) endpoints for "services" type connections */
  endpoints?: ServiceEndpoint[];
  /** Card metric mapping for "custom-json" type connections */
  cardMetrics?: CardMetricsConfig;
  meta: {
    description?: string;
    [key: string]: unknown;
  };
}

export interface ConnectionsFile {
  connections: ConnectionConfig[];
}

// --- Services watchlist (custom HTTP/HTTPS endpoint monitoring) ---

export type ServiceProtocol = "http" | "https" | "tcp" | "udp";

export interface ServiceEndpoint {
  id: string;
  name: string;
  protocol: ServiceProtocol;
  host: string;
  port: number;
  /** Health check path, default "/" */
  path?: string;
  /** Latency above this (ms) marks the endpoint yellow, default 500 */
  slowThresholdMs?: number;
}

export type ServiceEndpointStatus = "green" | "yellow" | "red";

export interface ServiceEndpointResult {
  id: string;
  name: string;
  status: ServiceEndpointStatus;
  latencyMs: number | null;
  statusCode: number | null;
  checkedAt: string;
}

export interface ServicesStatus {
  endpoints: ServiceEndpointResult[];
}

// --- Custom JSON endpoint (user-defined JSON API integration) ---

export type CardStatFormat = "auto" | "ms" | "percent" | "bytes" | "mb" | "gb" | "duration";

export interface CardMetricStat {
  /** Dot-separated JSON path into the endpoint response (e.g. "data.uptime_s") */
  path: string;
  /** Display label override */
  label: string;
  /** Value formatting */
  format: CardStatFormat;
}

export interface CardMetricsConfig {
  /** number field path plotted on the sparkline (default: endpoint latency) */
  sparklinePath?: string | null;
  /** Up to 4 scalar stats shown in the stat strip */
  stats?: CardMetricStat[];
  /** array field path rendered as a compact pill strip */
  listPath?: string | null;
}

// --- Provider Status Results (returned by adapters) ---

export type NodeStatus = "online" | "degraded" | "offline";

export interface LoadedModel {
  id: string;
  /** Context window size in tokens, if reported */
  contextLength?: number;
  /** Modalities: text, vision, image, audio, etc. */
  modalities?: string[];
  /** VRAM usage in bytes (Ollama-specific) */
  sizeVram?: number;
  /** Total size in bytes */
  size?: number;
}

export interface CreditInfo {
  /** Remaining balance in USD (account-wide) */
  totalCredits?: number;
  /** Total usage in USD (account-wide) */
  totalUsage?: number;
  /** Remaining after usage */
  balance?: number;
  /** Key-scoped spend */
  usage?: number;
  usageDaily?: number;
  usageWeekly?: number;
  usageMonthly?: number;
  /** Key limit */
  limit?: number;
  limitRemaining?: number;
}

export interface LatencyMeasure {
  /** Response time in milliseconds */
  ms: number;
  /** Timestamp of measurement */
  at: string;
}

export interface GpuProcess {
  pid: number;
  name: string;
  vramMb: number;
}

export interface GpuInfo {
  index: number;
  name: string;
  utilizationPct: number;
  vramUsedMb: number;
  vramTotalMb: number;
  tempC: number;
  powerW: number;
  powerLimitW: number;
  fanPct: number;
  processes: GpuProcess[];
}

/** A Proxmox guest (VM or LXC container) */
export interface ProxmoxGuest {
  vmid: number;
  name: string;
  status: string;
  cpu: number;
  mem: number;
  maxmem: number;
  type: "vm" | "ct";
}

/** Normalized Proxmox VE host status (from /api/proxmox/[id]) */
export interface ProxmoxStatus {
  nodeName: string;
  cpuPercent: number;
  memUsedGb: number;
  memTotalGb: number;
  memPercent: number;
  uptimeSeconds: number;
  vms: ProxmoxGuest[];
  lxcs: ProxmoxGuest[];
  /** Cleaned CPU model string from PVE cpuinfo (e.g. "Intel Xeon E5-2650 v4 @ 2.20GHz") */
  cpuModel?: string;
  cpuCores?: number;
  cpuThreads?: number;
  cpuSockets?: number;
}

/** Normalized Hermes agent gateway telemetry (from /api/status) */
export interface HermesComponentStatus {
  name: string;
  status: string;
}

export interface HermesStatus {
  version?: string;
  releaseDate?: string;
  /** Overall gateway health string (e.g. "ok", "degraded") */
  overall?: string;
  /** gateway_state / gateway_running */
  gatewayState?: string;
  platforms?: { configured: number; connected: number };
  /** components.dashboard.recent_unhandled_errors */
  recentErrors?: number;
  /** Component statuses for gateway, dashboard, storage, platforms */
  components: HermesComponentStatus[];
}

export interface ProviderStatusResult {
  connectionId: string;
  status: NodeStatus;
  latencyMs: number;
  timestamp: string;

  // Local LLM fields
  loadedModels?: LoadedModel[];
  totalModelsInstalled?: number;
  contextLength?: number;

  // Cloud provider fields (OpenRouter)
  credits?: CreditInfo;

  // Agent/Memory fields
  activeSessions?: number;
  gatewayStatus?: string;
  banks?: string[];
  memoryHealth?: string;
  /** Hermes agent gateway telemetry */
  hermes?: HermesStatus;

  // GPU node fields
  gpus?: GpuInfo[];

  // Proxmox VE host fields
  proxmox?: ProxmoxStatus;

  // Services watchlist fields
  services?: ServicesStatus;

  // Custom JSON endpoint fields
  /** Configured card metrics resolved from the raw JSON payload */
  cardMetrics?: CardMetricsConfig;

  // Generic fields
  httpStatus?: number;
  rawPayload?: unknown;

  // Error info
  error?: string;
}

// --- API Request/Response Types ---

export interface StatusResponse {
  nodes: ProviderStatusResult[];
  summary: {
    totalNodes: number;
    onlineNodes: number;
    degradedNodes: number;
    offlineNodes: number;
    totalLoadedModels: number;
    totalVramBytes: number;
    cloudBalance?: number;
  };
}

export interface InferenceTestRequest {
  connectionId: string;
  model?: string;
  prompt?: string;
}

export interface InferenceTestResponse {
  success: boolean;
  connectionId: string;
  model?: string;
  ttftMs?: number;
  tokensPerSec?: number;
  totalTokens?: number;
  responseText?: string;
  error?: string;
}

export interface UnloadModelRequest {
  connectionId: string;
  model: string;
}

export interface UnloadModelResponse {
  success: boolean;
  connectionId: string;
  model: string;
  error?: string;
}

// --- Connection CRUD types ---

export interface ConnectionCreateRequest {
  name: string;
  type: ProviderType;
  baseUrl: string;
  apiKeyRef?: string | null;
  category?: ConnectionCategory;
  webUiUrl?: string | null;
  /** Optional card/watchlist icon: full URL or dashboard-icons slug */
  icon?: string | null;
  connectsTo?: string[];
  /** Optional display-only label (e.g. Proxmox host memory type like "DDR4 ECC") */
  memoryType?: string | null;
  /** Watchlist endpoints for "services" type connections */
  endpoints?: ServiceEndpoint[];
  /** Card metric mapping for "custom-json" type connections */
  cardMetrics?: CardMetricsConfig;
  meta?: Record<string, unknown>;
}

export type ConnectionUpdateRequest = Partial<ConnectionCreateRequest> & {
  enabled?: boolean;
};

// Masked connection for client display (never includes raw API keys)
export interface MaskedConnection extends ConnectionConfig {
  /** "env:VAR_NAME" or "***" if a local key is stored, or null */
  apiKeyDisplay: string;
}

// --- Demo Mode Latency Seeds ---

export interface LatencySeed {
  connectionId: string;
  values: number[];
}

// --- Adapter Interface ---

export interface ProviderAdapter {
  /** The provider type this adapter handles */
  type: ProviderType;

  /** Poll the provider for current status */
  getStatus(config: ConnectionConfig): Promise<ProviderStatusResult>;

  /** Optionally run a test inference (LLM providers only) */
  testInference?(
    config: ConnectionConfig,
    model?: string,
    prompt?: string,
  ): Promise<InferenceTestResponse>;

  /** Optionally unload a model (Ollama only) */
  unloadModel?(
    config: ConnectionConfig,
    model: string,
  ): Promise<UnloadModelResponse>;
}