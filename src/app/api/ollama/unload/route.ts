import { NextRequest, NextResponse } from "next/server";
import { findConnection } from "@/lib/config";
import { getAdapter } from "@/lib/adapters/registry";
import type {
  UnloadModelRequest,
  UnloadModelResponse,
} from "@/lib/types";

/** POST /api/ollama/unload — unload a model from Ollama to free VRAM */
export async function POST(
  req: NextRequest,
): Promise<NextResponse<UnloadModelResponse>> {
  try {
    const body: UnloadModelRequest = await req.json();

    if (!body.connectionId || !body.model) {
      return NextResponse.json({
        success: false,
        connectionId: body.connectionId ?? "",
        model: body.model ?? "",
        error: "connectionId and model are required",
      });
    }

    const connection = findConnection(body.connectionId);
    if (!connection) {
      return NextResponse.json({
        success: false,
        connectionId: body.connectionId,
        model: body.model,
        error: "Connection not found",
      });
    }

    if (connection.type !== "ollama") {
      return NextResponse.json({
        success: false,
        connectionId: body.connectionId,
        model: body.model,
        error: "Model unload is only supported for Ollama providers",
      });
    }

    const adapter = getAdapter(connection.type);
    if (!adapter.unloadModel) {
      return NextResponse.json({
        success: false,
        connectionId: body.connectionId,
        model: body.model,
        error: "This adapter does not support model unloading",
      });
    }

    const result = await adapter.unloadModel(connection, body.model);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({
      success: false,
      connectionId: "",
      model: "",
      error: message,
    });
  }
}