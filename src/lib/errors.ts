import { NextResponse } from "next/server";

export type ApiErrorCode =
  | "BAD_REQUEST"
  | "INVALID_JSON"
  | "VALIDATION_ERROR"
  | "UNAUTHORIZED"
  | "NOT_FOUND"
  | "DUPLICATE_LEAD"
  | "INVALID_STATUS_TRANSITION"
  | "INTERNAL_ERROR";

export interface ErrorPayload {
  error: {
    code: ApiErrorCode;
    message: string;
    details?: unknown;
  };
}

export function errorResponse(
  status: number,
  code: ApiErrorCode,
  message: string,
  details?: unknown
): NextResponse<ErrorPayload> {
  const payload: ErrorPayload = {
    error: {
      code,
      message,
      ...(details !== undefined ? { details } : {}),
    },
  };
  return NextResponse.json(payload, { status });
}

export async function parseJsonBody(
  request: Request
): Promise<{ ok: true; data: unknown } | { ok: false; response: NextResponse<ErrorPayload> }> {
  try {
    const text = await request.text();
    if (!text.trim()) {
      return {
        ok: false,
        response: errorResponse(400, "INVALID_JSON", "Request body cannot be empty."),
      };
    }
    const data: unknown = JSON.parse(text);
    if (typeof data !== "object" || data === null || Array.isArray(data)) {
      return {
        ok: false,
        response: errorResponse(
          400,
          "INVALID_JSON",
          "Request body must be a JSON object."
        ),
      };
    }
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: errorResponse(400, "INVALID_JSON", "Malformed JSON request body."),
    };
  }
}
