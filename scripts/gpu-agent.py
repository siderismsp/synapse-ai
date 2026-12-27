#!/usr/bin/env python3
"""
GPU Agent — Zero-dependency GPU monitoring endpoint for Local AI Control Center.

Serves JSON at GET /gpu with per-GPU metrics from nvidia-smi.
Uses only Python stdlib (http.server, subprocess, json, os).

Usage:
    python scripts/gpu-agent.py
    PORT=9500 python scripts/gpu-agent.py

Environment:
    PORT — listen port (default: 9401)
    HOST — bind address (default: 0.0.0.0)
"""

import json
import os
import subprocess
import sys
from http.server import HTTPServer, BaseHTTPRequestHandler

PORT = int(os.environ.get("PORT", 9401))
HOST = os.environ.get("HOST", "0.0.0.0")

# nvidia-smi query for all GPUs
NVIDIA_SMI_QUERY = [
    "nvidia-smi",
    "--query-gpu=index,name,utilization.gpu,memory.used,memory.total,"
    "temperature.gpu,power.draw,power.limit,fan.speed",
    "--format=csv,noheader,nounits",
]

# nvidia-smi query for running processes
NVIDIA_SMI_PROCS = [
    "nvidia-smi",
    "--query-compute-apps=pid,process_name,used_memory",
    "--format=csv,noheader,nounits",
]


def query_nvidia_smi(cmd):
    """Run an nvidia-smi command and return stripped stdout lines."""
    try:
        result = subprocess.run(
            cmd, capture_output=True, text=True, timeout=10
        )
        if result.returncode != 0:
            return []
        return [line.strip() for line in result.stdout.strip().split("\n") if line.strip()]
    except (FileNotFoundError, subprocess.TimeoutExpired):
        return []


def get_gpu_info():
    """Collect per-GPU metrics and attach running processes."""
    # Get per-GPU metrics
    gpu_lines = query_nvidia_smi(NVIDIA_SMI_QUERY)
    if not gpu_lines:
        return None

    # Get process list
    proc_lines = query_nvidia_smi(NVIDIA_SMI_PROCS)

    # Build a map of GPU index -> processes (nvidia-smi doesn't always report GPU index per process,
    # so we assign all processes to the first GPU as a best-effort)
    processes_by_gpu = {}
    for line in proc_lines:
        parts = [p.strip() for p in line.split(",")]
        if len(parts) >= 3:
            try:
                pid = int(parts[0])
                name = parts[1]
                vram_mb = float(parts[2])
                # Best-effort: assign to GPU 0 if we can't determine which GPU
                processes_by_gpu.setdefault(0, []).append({
                    "pid": pid,
                    "name": name,
                    "vramMb": round(vram_mb, 1),
                })
            except (ValueError, IndexError):
                continue

    gpus = []
    for line in gpu_lines:
        parts = [p.strip() for p in line.split(",")]
        if len(parts) < 9:
            continue
        try:
            idx = int(parts[0])
            gpu = {
                "index": idx,
                "name": parts[1],
                "utilizationPct": float(parts[2]),
                "vramUsedMb": float(parts[3]),
                "vramTotalMb": float(parts[4]),
                "tempC": float(parts[5]),
                "powerW": float(parts[6]),
                "powerLimitW": float(parts[7]),
                "fanPct": float(parts[8]) if parts[8] != "[N/A]" else 0,
                "processes": processes_by_gpu.get(idx, []),
            }
            gpus.append(gpu)
        except (ValueError, IndexError):
            continue

    return gpus if gpus else None


class_gpu_handler = None  # forward reference


class GPUMonitorHandler(BaseHTTPRequestHandler):
    """HTTP handler that serves GPU metrics as JSON."""

    def do_GET(self):
        if self.path == "/gpu" or self.path == "/":
            gpus = get_gpu_info()
            if gpus is None:
                self.send_response(503)
                self.send_header("Content-Type", "application/json")
                self.end_headers()
                self.wfile.write(
                    json.dumps({"error": "nvidia-smi not available or no GPUs found"}).encode()
                )
                return

            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(json.dumps({"gpus": gpus}).encode())
        else:
            self.send_response(404)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(json.dumps({"error": "not found"}).encode())

    def log_message(self, format, *args):
        """Suppress default logging to keep output clean."""
        pass


def main():
    server = HTTPServer((HOST, PORT), GPUMonitorHandler)
    print(f"GPU Agent listening on {HOST}:{PORT}")
    print(f"  GET /gpu — per-GPU metrics from nvidia-smi")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down GPU Agent.")
        server.shutdown()


if __name__ == "__main__":
    main()