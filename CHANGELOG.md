# Changelog

All notable changes to Synapse are documented in this file.

## [0.1.0] — Initial Public Release

### Added
- **Proxmox VE integration**: read-only `PVEAuditor` API token support, live host CPU model / memory / uptime, VM & LXC guest lists, optional memory-type tag (`DDR4 ECC`), and an Inspect drawer with hardware summary.
- **Services watchlist card**: a single consolidated card monitoring multiple self-hosted endpoints over HTTP, HTTPS, TCP, or UDP with Red/Yellow/Green status, per-endpoint latency sparklines (last 20 samples), status/uptime tooltips, and quick inline endpoint editing.
- **AI stack monitoring**: OpenAI-compatible / Ollama / OpenRouter / Hermes provider adapters with latency tracking and a built-in Playground.
- **GPU telemetry**: multi-GPU utilization, VRAM, temperature, and wattage with inline sparklines.
- **Memory System constellation**: interactive 200-node Hindsight memory graph that settles its layout once and parks — zero idle frames.
- **Topology map & Live Activity feed**: collapsible panels with real provider events (guest state changes, endpoint up/down transitions).
- **Card rearrangement**: Rearrange mode with server-persisted card ordering.
- **`Ctrl+K` command palette** and one-click **Demo Mode** with realistic mock data for every feature.

### Performance
- Eliminated all idle `requestAnimationFrame` loops — verified zero frames scheduled at idle.
- Page Visibility API pauses all polling, canvas, and sparkline work when the tab is hidden.
- Collapsed widgets unmount their internals (canvas/feed) instead of hiding via CSS.
- Dashboard cards memoized (`React.memo`) so a single node's telemetry poll no longer re-renders the whole grid.
- Device-pixel-ratio capped at 2 on all canvas rendering.

[0.1.0]: https://github.com/siderismsp/synapse-ai/releases/tag/v0.1.0