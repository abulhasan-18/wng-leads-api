import crypto from "crypto";
import { NextResponse } from "next/server";
import { errorResponse, ErrorPayload } from "./errors";

function sha256(value: string): Buffer {
  return crypto.createHash("sha256").update(value, "utf8").digest();
}

function getConfiguredApiKeys(): string[] {
  const raw = process.env.API_KEY ?? "";
  return raw
    .split(",")
    .map((k) => k.trim())
    .filter((k) => k.length > 0);
}

/**
 * Validates the `x-api-key` header in constant time against configured `API_KEY` env var(s).
 * Returns null if authorized, or a NextResponse (401/500) to return immediately.
 */
export function requireApiKey(
  request: Request
): NextResponse<ErrorPayload> | null {
  const configuredKeys = getConfiguredApiKeys();
  if (configuredKeys.length === 0) {
    return errorResponse(
      500,
      "INTERNAL_ERROR",
      "Server authentication is not configured."
    );
  }

  const provided = request.headers.get("x-api-key")?.trim() ?? "";
  if (!provided) {
    return errorResponse(
      401,
      "UNAUTHORIZED",
      "Missing API key. Provide a valid key in the x-api-key header."
    );
  }

  const providedDigest = sha256(provided);
  let matched = false;
  for (const key of configuredKeys) {
    const keyDigest = sha256(key);
    if (crypto.timingSafeEqual(providedDigest, keyDigest)) {
      matched = true;
    }
  }

  if (!matched) {
    return errorResponse(401, "UNAUTHORIZED", "Invalid API key.");
  }

  return null;
}
