import { NextResponse } from "next/server";

export type ApiErrorCode =
  | "invalid_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "conflict"
  | "rate_limited"
  | "internal";

const STATUS_BY_CODE: Record<ApiErrorCode, number> = {
  invalid_request: 400,
  unauthorized: 401,
  forbidden: 403,
  not_found: 404,
  conflict: 409,
  rate_limited: 429,
  internal: 500,
};

/**
 * Structured JSON error envelope: { error: { code, message, ...extra } }.
 * Never leaks secret values or the existence of other users' resources.
 */
export function jsonError(
  code: ApiErrorCode,
  message: string,
  extra?: Record<string, unknown>,
  status?: number,
): NextResponse {
  return NextResponse.json(
    { error: { code, message, ...(extra ?? {}) } },
    { status: status ?? STATUS_BY_CODE[code] },
  );
}

/** Log a structured server-side error without secrets. */
export function logServerError(scope: string, err: unknown, context?: Record<string, unknown>) {
  const line = {
    level: "error",
    scope,
    message: err instanceof Error ? err.message : String(err),
    stack: err instanceof Error ? err.stack?.split("\n").slice(0, 4).join(" | ") : undefined,
    ...context,
  };
  console.error(JSON.stringify(line));
}
