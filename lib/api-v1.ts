import { NextResponse } from "next/server";
import { authenticateApiKey, hasScope, type AuthenticatedApiKey, type Scope } from "@/lib/api-key";
import { jsonError, logServerError } from "@/lib/errors";
import { consumeRateLimit, rateLimitHeaders } from "@/lib/rate-limit";

export function clientIp(req: Request): string {
  const xf = req.headers.get("x-forwarded-for");
  if (xf) return xf.split(",")[0].trim();
  return "local";
}

/**
 * Shared pipeline for /api/v1/*: pre-auth IP rate limiting, device-bound API
 * key authentication, per-key rate limiting, scope enforcement, structured
 * 500 on unexpected errors, and last_used_at bookkeeping.
 */
export async function withApiKey(
  req: Request,
  scope: Scope,
  handler: (auth: AuthenticatedApiKey, req: Request) => Promise<NextResponse>,
): Promise<NextResponse> {
  try {
    // Slow down unauthenticated brute force at the IP level.
    const ipRl = consumeRateLimit(`ip:${clientIp(req)}`, 120, 60_000);
    if (!ipRl.allowed) {
      return jsonError("rate_limited", "Too many requests. Slow down.", undefined, 429);
    }

    const authRes = await authenticateApiKey(req);
    if (!authRes.ok) {
      return jsonError(authRes.code, authRes.message, undefined, authRes.status);
    }
    const auth = authRes.auth;

    const rl = consumeRateLimit(`key:${auth.keyId}`);
    if (!rl.allowed) {
      const retryAfter = Math.max(1, Math.ceil((rl.resetAt - Date.now()) / 1000));
      return NextResponse.json(
        {
          error: {
            code: "rate_limited",
            message: "Rate limit exceeded for this API key.",
            retryAfter,
          },
        },
        { status: 429, headers: { "Retry-After": String(retryAfter), ...rateLimitHeaders(rl) } },
      );
    }

    if (!hasScope(auth, scope)) {
      return jsonError("forbidden", `API key lacks the required scope '${scope}'.`, {
        requiredScope: scope,
        scopes: auth.scopes,
      });
    }

    const res = await handler(auth, req);
    if (res.status < 400) {
      void authRes.updateLastUsed();
    }
    return res;
  } catch (err) {
    logServerError("api-v1", err, { path: new URL(req.url).pathname });
    return jsonError("internal", "Internal server error.");
  }
}

export async function readJsonBody(req: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await req.json();
    if (body && typeof body === "object" && !Array.isArray(body)) {
      return body as Record<string, unknown>;
    }
    return null;
  } catch {
    return null;
  }
}
