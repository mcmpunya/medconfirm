// In-memory sliding-window rate limiter for /api/v1/* (per API key, fallback per IP).
// Single-instance dev deployment: adequate for the PRD's rate-limit requirement.
// For multi-instance production, swap the Map for Redis (interface stays the same).

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export const DEFAULT_RATE_LIMIT = { limit: 60, windowMs: 60_000 };

/** Returns { allowed, remaining, resetAt } for the key. */
export function consumeRateLimit(
  key: string,
  limit: number = DEFAULT_RATE_LIMIT.limit,
  windowMs: number = DEFAULT_RATE_LIMIT.windowMs,
): { allowed: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  let b = buckets.get(key);
  if (!b || b.resetAt <= now) {
    b = { count: 0, resetAt: now + windowMs };
    buckets.set(key, b);
  }
  if (b.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: b.resetAt };
  }
  b.count += 1;
  // opportunistic cleanup
  if (buckets.size > 5000) {
    for (const [k, v] of buckets) if (v.resetAt <= now) buckets.delete(k);
  }
  return { allowed: true, remaining: limit - b.count, resetAt: b.resetAt };
}

export function rateLimitHeaders(r: { remaining: number; resetAt: number }): Record<string, string> {
  return {
    "X-RateLimit-Limit": String(DEFAULT_RATE_LIMIT.limit),
    "X-RateLimit-Remaining": String(Math.max(0, r.remaining)),
    "X-RateLimit-Reset": String(Math.ceil(r.resetAt / 1000)),
  };
}
