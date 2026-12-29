# Synapse

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square)](LICENSE)
[![AlternativeTo](https://img.shields.io/badge/AlternativeTo-Synapse_AI-1E3A8A?style=flat-square&logo=alternativeto&logoColor=white)](https://alternativeto.net/software/synapse-ai/about/)

> **A lightweight, self-hosted control plane for your Local & Hybrid AI stack — and your homelab.**

Synapse is a single-page dashboard that gives you one pane of glass over everything you run: local LLM engines, GPU clusters, Proxmox VE hypervisors, agent gateways, memory systems, and the self-hosted services that keep your homelab alive — including **any JSON API** via the Custom JSON Endpoint integration. It is deliberately low-noise: **zero idle `requestAnimationFrame` loops**, ~2% idle browser CPU, and ~115 MB tab memory when idle.

Built with **Next.js (App Router) + Docker**. No telemetry. No cloud dependency. Everything stays on your network.

![Dashboard](docs/screenshots/dashboard.png)

## Features

### 🖥️ Proxmox VE Integration
- Connect with a **read-only `PVEAuditor` API token** — Synapse never writes to your hypervisor.
- Live host telemetry: CPU model (cleaned of `(R)`/`(TM)` noise), CPU/RAM load bars, uptime, plus an optional memory-type tag (e.g. `MEMORY · DDR4 ECC`).
- Full VM / LXC guest list with per-guest status, and an **Inspect drawer** with hardware summary and guest details.

### 🧠 AI Stack & GPU Telemetry
- **Local LLM engine cards**: OpenAI-compatible (Strata), Ollama, and OpenRouter with latency sparklines, per-model metadata (context window, modality badges), and a built-in **Playground** for streaming chat.
- **Multi-GPU telemetry**: per-GPU utilization, VRAM, temperature, and wattage with process-level detail (per-PID GPU/memory power draw).
- **Hermes agent cards**: version / gateway / platforms / errors stat strip and per-component status (gateway, dashboard, storage, platforms) from the unauthenticated `/api/status` API.
- **Hindsight memory constellation** — a 200-node graph that settles its layout once and parks: zero frames rendered at idle.
- **Free-form topology map** (React Flow): drag nodes anywhere, draw your own edges between 4-sided connection anchors, Flowing/Solid edge styles, server-persisted layout — your arrangement always survives telemetry polls and reloads.

### 📡 Consolidated Services Watchlist
- A single card monitors **every endpoint you care about**: HTTP, HTTPS, TCP, or UDP probes against `IP:port`.
- **Red / Yellow / Green** status per endpoint — green = fast 2xx/3xx, yellow = slow or auth-gated, red = down/timeout/5xx.
- Inline **latency sparklines** (last 20 samples), real service favicons per row, hover tooltips with HTTP status and uptime percentage, and **quick inline editing** of host/port/name without leaving the dashboard.

### 🧩 Custom JSON Endpoints — bring any API onto the board
- Point Synapse at **any JSON URL** (with optional Bearer auth) and hit **Probe**: the response is flattened into candidate fields server-side.
- Pick exactly what your card shows: a **primary sparkline** field, up to **4 stat-strip metrics** (editable labels, `Auto`/`ms`/`%`/`Bytes`/`MB`/`GB`/`Duration` formats), and an optional **pills/list** field.
- Handles nested and dotted keys (e.g. Frigate's `cpu_usages["frigate.full_system"]`) without crashing on missing fields.

### 🎨 Real Icons, Low-Noise UI
- **Real favicons and brand SVGs everywhere**: a server-side favicon proxy fetches `<link rel="icon">` tags (TLS relaxed for self-signed LAN certs) with brand defaults for Ollama, OpenRouter, NVIDIA, and Proxmox — or set your own icon slug/URL per connection.
- **Collapsible** Topology and Live Activity bars — collapsed widgets consume 0% CPU (their internals unmount).
- **Rearrange mode** for reordering cards (persisted server-side), **`Ctrl+K` command palette**, dark obsidian theme, and one-click **Demo Mode** with realistic mock data for every feature.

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

| | |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Provider cards](docs/screenshots/cards.png) |
| **Inspect — GPU telemetry** | **Inspect — Ollama + latency history** |
| ![GPU inspect](docs/screenshots/inspect-gpu.png) | ![Ollama inspect](docs/screenshots/inspect-ollama.png) |
| **Inspect — Services watchlist** | **Inspect — Proxmox guests** |
| ![Services inspect](docs/screenshots/inspect-services.png) | ![Proxmox inspect](docs/screenshots/inspect-proxmox.png) |
| **Playground** | **Command palette (`Ctrl+K`)** |
| ![Playground](docs/screenshots/playground.png) | ![Command palette](docs/screenshots/command-palette.png) |

## Supported Providers

| Type | Purpose |
|---|---|
| `openai-compat` | Any OpenAI-compatible API (Strata, vLLM, LM Studio, LocalAI, llama.cpp server…) |
| `ollama` | Local Ollama engine |
| `openrouter` | OpenRouter cloud routing (credits + usage tracking) |
| `hermes` | Hermes agent gateway (full `/api/status` component telemetry) |
| `hindsight` | Hindsight memory system |
| `gpu-node` | GPU telemetry node (multi-GPU, per-process detail) |
| `proxmox` | Proxmox VE hypervisor (read-only PVEAuditor token) |
| `services` | HTTP/HTTPS/TCP/UDP endpoint watchlist |
| `custom-json` | **Any JSON API** — probe it, pick the fields, get a card |
| `generic` | Bare HTTP endpoint monitoring |

## Architecture

```
src/
├── app/
│   ├── api/
│   │   ├── connections/        # CRUD for connections.json
│   │   ├── cards/order         # Card rearrangement persistence
│   │   ├── favicon/            # Server-side favicon proxy (LAN TLS-relaxed)
│   │   ├── probe/              # JSON endpoint probing + field flattening
│   │   ├── status/             # Aggregated provider polling
│   │   ├── proxmox/[id]/       # Normalized Proxmox snapshots
│   │   ├── services/[id]/      # Endpoint health-check proxy
│   │   ├── topology/           # Graph positions + edges
│   │   ├── hindsight/          # Memory system stats
│   │   └── test-connection/    # Shared provider health probe
│   └── page.tsx                # Dashboard
├── components/                 # Cards, drawer, modals, constellation, topology,
│                               # ServiceIcon, CardMetricPicker, sparklines
├── hooks/                      # Polling, activity feed, page visibility
└── lib/
    ├── adapters/               # One adapter per provider type
    ├── demo-data.ts            # Demo mode fixtures
    └── types.ts                # Shared schema
```

All provider logic lives behind server-side API routes and a single adapter registry, so adding a new provider type is one adapter + one preset.

## Support

If Synapse is useful to you, please [leave a like on AlternativeTo](https://alternativeto.net/software/synapse-ai/about/) — it takes two seconds and helps the project get discovered by other homelabbers.

## License

MIT