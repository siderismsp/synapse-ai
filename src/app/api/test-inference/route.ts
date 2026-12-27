import { NextRequest, NextResponse } from "next/server";
import { findConnection } from "@/lib/config";
import { getAdapter } from "@/lib/adapters/registry";
import type {
  InferenceTestRequest,
  InferenceTestResponse,
} from "@/lib/types";

/** POST /api/test-inference — run a test inference on an LLM provider */
export async function POST(
  req: NextRequest,
): Promise<NextResponse<InferenceTestResponse>> {
  try {
    const body: InferenceTestRequest = await req.json();

    if (!body.connectionId) {
      return NextResponse.json({
        success: false,
        connectionId: "",
        error: "connectionId is required",
      });
    }

    const connection = findConnection(body.connectionId);
    if (!connection) {
      return NextResponse.json({
        success: false,
        connectionId: body.connectionId,
        error: "Connection not found",
      });
    }

    const adapter = getAdapter(connection.type);
    if (!adapter.testInference) {
      return NextResponse.json({
        success: false,
        connectionId: body.connectionId,
        error: `Provider type "${connection.type}" does not support inference testing`,
      });
    }

    const result = await adapter.testInference(
      connection,
      body.model,
      body.prompt,
    );
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unknown error";
    return NextResponse.json({
      success: false,
      connectionId: "",
      error: message,
    });
  }
}