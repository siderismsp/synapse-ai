import type { ProviderAdapter, ProviderType } from "../types";
import { openaiCompatAdapter } from "./openai-compat";
import { ollamaAdapter } from "./ollama";
import { openrouterAdapter } from "./openrouter";
import { hermesAdapter } from "./hermes";
import { hindsightAdapter } from "./hindsight";
import { gpuNodeAdapter } from "./gpu-node";
import { proxmoxAdapter } from "./proxmox";
import { servicesAdapter } from "./services";
import { customJsonAdapter } from "./custom-json";
import { genericAdapter } from "./generic";

const adapters: Record<ProviderType, ProviderAdapter> = {
  "openai-compat": openaiCompatAdapter,
  ollama: ollamaAdapter,
  openrouter: openrouterAdapter,
  hermes: hermesAdapter,
  hindsight: hindsightAdapter,
  "gpu-node": gpuNodeAdapter,
  proxmox: proxmoxAdapter,
  services: servicesAdapter,
  "custom-json": customJsonAdapter,
  generic: genericAdapter,
};

export function getAdapter(type: ProviderType): ProviderAdapter {
  const adapter = adapters[type];
  if (!adapter) {
    throw new Error(`No adapter registered for provider type: ${type}`);
  }
  return adapter;
}

export function getAdapterTypes(): ProviderType[] {
  return Object.keys(adapters) as ProviderType[];
}