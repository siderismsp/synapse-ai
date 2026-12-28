# Synapse

> **A lightweight, self-hosted control plane for your Local & Hybrid AI stack — and your homelab.**

Synapse is a single-page dashboard that gives you one pane of glass over everything you run: local LLM engines, GPU clusters, Proxmox VE hypervisors, memory systems, and the self-hosted services that keep your homelab alive. It is deliberately low-noise: **zero idle `requestAnimationFrame` loops**, ~2% idle browser CPU, and ~115 MB tab memory when idle.

Built with **Next.js (App Router) + Docker**. No telemetry. No cloud dependency. Everything stays on your network.

![Dashboard](docs/screenshots/dashboard.png)

## Features

### 🖥️ Proxmox VE Integration
- Connect with a **read-only `PVEAuditor` API token** — Synapse never writes to your hypervisor.
- Live host telemetry: CPU model (cleaned of `(R)`/`(TM)` noise), CPU/RAM load bars, uptime, plus an optional memory-type tag (e.g. `MEMORY · DDR4 ECC`).
- Full VM / LXC guest list with per-guest status, and an **Inspect drawer** with hardware summary and guest details.

### 🧠 AI Stack & GPU Telemetry
- **Local LLM engine monitoring**: OpenAI-compatible, Ollama, OpenRouter, and Hermes endpoints with latency tracking and a built-in **Playground**.
- **Multi-GPU telemetry**: per-GPU utilization, VRAM, temperature, and wattage with inline sparklines.
- **Agent status cards** and an interactive **Memory System constellation** (Hindsight integration) — a 200-node graph that settles its layout once and parks: zero frames rendered at idle.
- **Topology map** (React Flow) showing how your systems connect, plus a **Live Activity** feed of real events.

### 📡 Consolidated Services Watchlist
- A single card monitors **every endpoint you care about**: HTTP, HTTPS, TCP, or UDP probes against `IP:port`.
- **Red / Yellow / Green** status per endpoint — green = fast 2xx/3xx, yellow = slow or auth-gated, red = down/timeout/5xx.
- Inline **latency sparklines** (last 20 samples), hover tooltips with HTTP status and uptime percentage, and **quick inline editing** of host/port/name without leaving the dashboard.

### 🧩 Modular, Low-Noise UI
- **Collapsible** Topology and Live Activity bars — collapsed widgets consume 0% CPU (their internals unmount).
- **Rearrange mode** for reordering cards (persisted server-side).
- **`Ctrl+K` command palette**, dark obsidian theme, and one-click **Demo Mode** with realistic mock data for every feature.

## Quick Start

### Docker Compose (recommended)

```yaml
services:
  synapse:
    image: ghcr.io/siderismsp/synapse-ai:latest
    # or build locally: build: .
    ports:
      - "3010:3000"
    volumes:
      - ./data:/app/data        # persists connections.json (your dashboard config)
    environment:
      - PROXMOX_TOKEN=${PROXMOX_TOKEN}   # secrets referenced as env:VAR_NAME
    restart: unless-stopped
```

Then open `http://localhost:3010`, add connections via **Setup**, or flip on **Demo Mode** to explore first.

> **Secrets:** never store raw keys in the dashboard. Reference them as `env:VAR_NAME` in any API-key field and set the variable in the container environment.

### Local development

```bash
npm install
npm run dev
```

## Screenshots

| Dashboard | Compact Mode |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Compact](docs/screenshots/dashboard-compact.png) |

## Supported Providers

| Type | Purpose |
|---|---|
| `openai-compat` | Any OpenAI-compatible API (vLLM, LM Studio, LocalAI, llama.cpp server…) |
| `ollama` | Local Ollama engine |
| `openrouter` | OpenRouter cloud routing |
| `hermes` | Hermes gateway |
| `hindsight` | Hindsight memory system |
| `gpu-node` | GPU telemetry node |
| `proxmox` | Proxmox VE hypervisor (read-only PVEAuditor token) |
| `services` | HTTP/HTTPS/TCP/UDP endpoint watchlist |

## Architecture

```
src/
├── app/
│   ├── api/
│   │   ├── connections/        # CRUD for connections.json
│   │   ├── cards/order         # Card rearrangement persistence
│   │   ├── status/             # Aggregated provider polling
│   │   ├── proxmox/[id]/       # Normalized Proxmox snapshots
│   │   ├── services/[id]/      # Endpoint health-check proxy
│   │   ├── topology/           # Graph edges
│   │   ├── hindsight/          # Memory system stats
│   │   └── test-connection/    # Shared provider health probe
│   └── page.tsx                # Dashboard
├── components/                 # Cards, drawer, modals, constellation, topology
├── hooks/                      # Polling, activity feed, page visibility
└── lib/
    ├── adapters/               # One adapter per provider type
    ├── demo-data.ts            # Demo mode fixtures
    └── types.ts                # Shared schema
```

All provider logic lives behind server-side API routes and a single adapter registry, so adding a new provider type is one adapter + one preset.

## License

MIT