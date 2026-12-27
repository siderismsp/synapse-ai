import fs from "fs";
import path from "path";
import type { ConnectionConfig, ConnectionsFile, MaskedConnection } from "./types";

const DATA_DIR = path.join(process.cwd(), "data");
const CONNECTIONS_FILE = path.join(DATA_DIR, "connections.json");
const EXAMPLE_FILE = path.join(DATA_DIR, "connections.example.json");

/**
 * Ensure data/connections.json exists. On first run, copies the example file.
 */
function ensureConnectionsFile(): void {
  if (!fs.existsSync(CONNECTIONS_FILE) && fs.existsSync(EXAMPLE_FILE)) {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.copyFileSync(EXAMPLE_FILE, CONNECTIONS_FILE);
  }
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
 */
export function resolveApiKey(connection: ConnectionConfig): string | null {
  if (!connection.apiKeyRef) return null;
  if (connection.apiKeyRef.startsWith("env:")) {
    const envVar = connection.apiKeyRef.slice(4);
    return process.env[envVar] ?? null;
  }
  // If we ever store local keys server-side, they'd go here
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