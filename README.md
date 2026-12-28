# Synapse

**Local & Hybrid AI Control Plane** — a polished, desktop-grade operational dashboard for Local LLM users who want one central instrument panel to monitor their entire AI stack.

Monitor local inference servers, cloud/hybrid routers, agent runtimes, GPU hosts, and memory services without hopping between separate WebUIs. Works out-of-the-box for any stack via a plug-and-play provider system with both a config file and an in-app **Add / Edit Connection** UI.

![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)
![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-4-38bdf8?logo=tailwindcss)
![Docker](https://img.shields.io/badge/Docker-ready-2496ED?logo=docker&logoColor=white)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)

---

## Screenshots

### Initial Setup
Fresh-stack onboarding: add and probe connections before persisting them, with live status, re-test, and one-click launch.

![Initial Setup](docs/initial-setup.png)

### Dashboard — Demo Mode
The full instrument panel in Demo Mode: overview strip with loaded models and cloud balance, topology map with live telemetry panel, and provider-aware service cards with latency sparklines.

![Synapse Dashboard](docs/dashboard-demo.png)

### GPU Monitor — nvtop-Style Telemetry
Per-GPU Compute %, VRAM, temperature, power, and fan gauges with active process lists, expanded in the details drawer.

![GPU Monitor](docs/gpu-monitor.png)

### Diagnostic Playground
Multi-turn streaming chat console for any inference-capable provider, with per-reply TTFT, tokens/sec, and token count telemetry.

![Playground](docs/playground.png)

---

## Features

### Multi-System Provider Adapters
All polling happens **server-side** to avoid CORS issues and keep API keys out of the client bundle.

| Provider | Type | Capabilities |
|----------|------|-------------|
| **OpenAI-Compatible** | `openai-compat` | Strata, vLLM, LM Studio, llama-server, LocalAI — polls `/v1/models`, extracts context length & modalities |
| **Ollama** | `ollama` | `/api/ps` for loaded models + VRAM, `/api/tags` for installed count, **Unload Model** to free VRAM |
| **OpenRouter** | `openrouter` | Key-scoped spend (`/key`), account-wide balance (`/credits`), graceful 403 fallback |
| **Hermes** | `hermes` | Agent gateway health, active sessions, gateway status |
| **Hindsight** | `hindsight` | Memory store health, banks listing |
| **GPU Node** | `gpu-node` | Remote `nvtop`-style GPU monitoring via `gpu-agent.py` — per-GPU utilization, VRAM, temp, power, fan, processes |
| **Generic HTTP** | `generic` | Configurable health URL + latency check (Open WebUI, NocoDB, ComfyUI, etc.) |

### Dashboard
- **Active Models Overview Strip** — online node count, every loaded model across all servers with VRAM/context, cloud credit balance
- **Interactive SVG Topology Map** — live architecture diagram with animated links, status LEDs, click-to-inspect
- **Provider-Aware Service Cards** — inline SVG latency sparklines, VRAM bars, credit gauges, action buttons
- **Details Slide-Over Drawer** — full latency history chart, live **Test Inference** runner (TTFT + tokens/sec), raw JSON viewer
- **`+ Add Connection` Modal** — add/edit services with provider presets
- **Command Palette (`Ctrl+K`)** — keyboard-first launcher for refresh, inspect, add connection, open UI

### Demo Mode
Toggle **Demo** in the header to feed realistic mock telemetry into the UI — sparklines animate, topology links flow, VRAM bars fill, and the OpenRouter gauge shows balances without any live servers running. Pre-seeded with 15 latency points per node.

### Performance
- **Zero heavy charting libraries** — all sparklines, gauges, and the topology map are lightweight inline SVG
- **GPU-composited CSS only** — animates `transform`, `opacity`, and `stroke-dashoffset`
- **Smart polling** — 10s intervals with `Promise.allSettled` + 3s timeout per service; pauses when tab is hidden
- **`prefers-reduced-motion`** respected

---

## Quick Start

### Local Development

```bash
# Clone the repo
git clone https://github.com/yourusername/local-ai-control-center.git
cd local-ai-control-center

# Install dependencies
npm install

# Copy env template (optional — for API keys)
cp .env.example .env.local

# Start dev server
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) — the **Initial Setup** view opens on a fresh stack. You can add connections manually, use **Load Example Stack**, or click **Demo** in the header for mock data.

### Docker Deployment

```bash
# Build and run
docker compose up -d

# Or build manually
docker build -t local-ai-control-center .
docker run -d -p 3000:3000 \
  -v ./data:/app/data \
  --env-file .env \
  local-ai-control-center
```

The `./data` volume mount persists your connections across container rebuilds.

---

## GPU Agent

Synapse includes a zero-dependency Python script for remote GPU monitoring via `nvidia-smi`. Run it on any machine with NVIDIA GPUs (local or remote) and add it as a `gpu-node` connection.

### Running the GPU Agent

```bash
# Default: listens on port 9401
python scripts/gpu-agent.py

# Custom port
PORT=9500 python scripts/gpu-agent.py

# Custom bind address
HOST=0.0.0.0 PORT=9500 python scripts/gpu-agent.py
```

The agent serves JSON at `GET /gpu` with per-GPU metrics:

```json
{
  "gpus": [
    {
      "index": 0,
      "name": "NVIDIA GeForce RTX 4090",
      "utilizationPct": 72,
      "vramUsedMb": 18432,
      "vramTotalMb": 24576,
      "tempC": 65,
      "powerW": 310,
      "powerLimitW": 450,
      "fanPct": 52,
      "processes": [
        { "pid": 4821, "name": "llama-server", "vramMb": 12288 }
      ]
    }
  ]
}
```

### Adding a GPU Node to Synapse

1. Run `gpu-agent.py` on your GPU host
2. In Synapse, click **+ Add Connection** → select **GPU Node (nvtop-style)**
3. Set the Base URL to `http://<gpu-host-ip>:9401`
4. The dashboard will show per-GPU Compute %, VRAM %, temp, power, fan, and active processes

No dependencies required — uses only Python stdlib (`http.server`, `subprocess`, `json`).

---

## Configuration

### `data/connections.json`

This file defines your AI stack. On a fresh install it starts empty and the in-app **Initial Setup** workflow guides you (add connections manually, or click **Load Example Stack** to copy `connections.example.json`). You can also edit the file directly or use the **+ Add Connection** UI.

```jsonc
{
  "connections": [
    {
      "id": "my-engine",           // unique identifier
      "name": "My vLLM Server",    // display name
      "type": "openai-compat",     // provider type (see table above)
      "baseUrl": "http://localhost:8080",
      "apiKeyRef": "env:MY_API_KEY",  // "env:VAR" reads from process.env, or null
      "enabled": true,
      "category": "local-engine",  // local-engine | cloud-router | agent | memory | generic
      "webUiUrl": null,            // optional link to the provider's own web UI
      "connectsTo": ["ollama"],    // IDs of connected nodes (for topology map)
      "meta": {}
    }
  ]
}
```

### `.env.local`

Store API keys as environment variables and reference them in `connections.json`:

```bash
# .env.local
OPENROUTER_API_KEY=sk-or-v1-xxxxx
STRATA_API_KEY=sk-strata-xxxxx
HERMES_API_KEY=hermes-xxxxx
```

Then in `connections.json`:
```json
"apiKeyRef": "env:OPENROUTER_API_KEY"
```

API keys are **never exposed to the browser** — all polling happens server-side.

---

## API Routes

| Route | Method | Description |
|-------|--------|-------------|
| `/api/status` | GET | Poll all enabled connections, return status + summary |
| `/api/connections` | GET | List all connections (keys masked) |
| `/api/connections` | POST | Create a new connection |
| `/api/connections/[id]` | PATCH | Update a connection |
| `/api/connections/[id]` | DELETE | Remove a connection |
| `/api/test-inference` | POST | Run test inference (TTFT + tokens/sec) |
| `/api/ollama/unload` | POST | Unload an Ollama model to free VRAM |

---

## Architecture

```
src/
├── app/
│   ├── api/
│   │   ├── status/route.ts          # Parallel status polling
│   │   ├── connections/route.ts     # CRUD (masked keys)
│   │   ├── connections/[id]/route.ts
│   │   ├── test-inference/route.ts  # Streaming TTFT measurement
│   │   └── ollama/unload/route.ts   # VRAM freeing
│   ├── layout.tsx                   # Root layout (Geist fonts, dark theme)
│   ├── page.tsx                     # Dashboard entry
│   └── globals.css                  # Obsidian design system
├── lib/
│   ├── types.ts                     # All TypeScript types
│   ├── config.ts                    # JSON config loader, API key resolver
│   ├── demo-data.ts                 # Mock telemetry for Demo Mode
│   └── adapters/
│       ├── registry.ts              # ProviderType → adapter mapping
│       ├── openai-compat.ts         # Strata/vLLM/LM Studio
│       ├── ollama.ts                # Ollama with VRAM tracking
│       ├── openrouter.ts            # OpenRouter credits/spend
│       ├── hermes.ts                # Agent gateway
│       ├── hindsight.ts             # Memory store
│       └── generic.ts               # HTTP health check
└── components/
    ├── DashboardProvider.tsx         # Client context (polling, demo mode, CRUD)
    ├── DashboardPage.tsx            # Main layout + header
    ├── OverviewStrip.tsx            # Summary bar
    ├── TopologyMap.tsx              # Interactive SVG diagram
    ├── ServiceCard.tsx              # Provider-aware cards
    ├── Sparkline.tsx                # Inline SVG latency sparkline
    ├── DetailsDrawer.tsx            # Slide-over detail panel
    ├── ConnectionModal.tsx          # Add/Edit connection form
    └── CommandPalette.tsx           # Ctrl+K launcher
```

---

## License

MIT
