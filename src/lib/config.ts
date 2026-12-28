import fs from "fs";
import path from "path";
import type { ConnectionConfig, ConnectionsFile, MaskedConnection } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const CONNECTIONS_FILE = path.join(DATA_DIR, "connections.json");
const EXAMPLE_FILE = path.join(DATA_DIR, "connections.example.json");

/**
 * Ensure data/connections.json exists.
 * A fresh install boots with an empty stack so the Initial Setup
 * workflow appears; the example file is only copied when the user
 * explicitly asks for it via POST /api/connections/seed.
 */
function ensureConnectionsFile(): void {
  if (!fs.existsSync(CONNECTIONS_FILE)) {
    fs.writeFileSync(CONNECTIONS_FILE, JSON.stringify({ connections: [] }, null, 2), "utf-8");
  }
}

/** Copy connections.example.json → connections.json (user-initiated only). */
export function seedExampleConnections(): { seeded: boolean } {
  if (!fs.existsSync(EXAMPLE_FILE)) {
    return { seeded: false };
  }
  ensureConnectionsFile();
  const current: ConnectionsFile = JSON.parse(
    fs.readFileSync(CONNECTIONS_FILE, "utf-8"),
  );
  if ((current.connections ?? []).length > 0) {
    // Never overwrite an existing stack
    return { seeded: false };
  }
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  fs.copyFileSync(EXAMPLE_FILE, CONNECTIONS_FILE);
  return { seeded: true };
}

export function loadConnections(): ConnectionConfig[] {
  ensureConnectionsFile();
  if (!fs.existsSync(CONNECTIONS_FILE)) {
    return [];
  }
  const raw = fs.readFileSync(CONNECTIONS_FILE, "utf-8");
  const parsed: ConnectionsFile = JSON.parse(raw);
  return parsed.connections ?? [];
}

export function saveConnections(connections: ConnectionConfig[]): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  const data: ConnectionsFile = { connections };
  fs.writeFileSync(CONNECTIONS_FILE, JSON.stringify(data, null, 2), "utf-8");
}

export function findConnection(id: string): ConnectionConfig | undefined {
  return loadConnections().find((c) => c.id === id);
}

/**
 * Resolve an apiKeyRef to the actual key.
 * Supports "env:VAR_NAME" pattern. Returns null if no ref or env var not set.
 * Raw keys typed directly into the form are stored server-side in
 * connections.json (which is gitignored) and returned as-is.
 */
export function resolveApiKey(connection: ConnectionConfig): string | null {
  if (!connection.apiKeyRef) return null;
  if (connection.apiKeyRef.startsWith("env:")) {
    const envVar = connection.apiKeyRef.slice(4);
    return process.env[envVar] ?? null;
  }
  return connection.apiKeyRef;
}

/**
 * Mask a connection for client display — never expose raw API keys.
 */
export function maskConnection(conn: ConnectionConfig): MaskedConnection {
  let apiKeyDisplay: string;
  if (!conn.apiKeyRef) {
    apiKeyDisplay = "none";
  } else if (conn.apiKeyRef.startsWith("env:")) {
    apiKeyDisplay = conn.apiKeyRef;
  } else {
    apiKeyDisplay = "***";
  }
  const { apiKeyRef, ...rest } = conn;
  return { ...rest, apiKeyRef, apiKeyDisplay };
}