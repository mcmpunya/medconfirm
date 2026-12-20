import crypto from "node:crypto";
import { prisma } from "@/lib/db";

export const API_KEY_PREFIX = "mk_";
export const VALID_SCOPES = ["med:read", "med:confirm", "med:manage"] as const;
export type Scope = (typeof VALID_SCOPES)[number];

export interface AuthenticatedApiKey {
  keyId: string;
  userId: string;
  deviceId: string;
  deviceName: string;
  scopes: Scope[];
  keyPrefix: string;
}

/** Generate a raw API key (shown to the user exactly once). */
export function generateRawApiKey(): string {
  // 32 bytes of entropy, url-safe base64 -> ~43 chars
  return API_KEY_PREFIX + crypto.randomBytes(32).toString("base64url");
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function isValidRawKey(raw: string): boolean {
  return raw.startsWith(API_KEY_PREFIX) && raw.length >= API_KEY_PREFIX.length + 16;
}

/**
 * Resolve an API key from a request. Accepts `Authorization: Bearer mk_...`
 * or `X-API-Key: mk_...`. If `X-Device-Id` is supplied it must match the key's
 * bound device_id (PRD §2.2). Returns a discriminated result — callers must
 * respond uniformly on failure so existence of other accounts' keys is never
 * leaked.
 */
export async function authenticateApiKey(req: Request): Promise<
  | { ok: true; auth: AuthenticatedApiKey; updateLastUsed: () => Promise<void> }
  | { ok: false; status: number; code: "unauthorized" | "invalid_request"; message: string }
> {
  let raw: string | null = null;

  const authz = req.headers.get("authorization");
  if (authz) {
    const m = /^Bearer\s+(.+)$/i.exec(authz.trim());
    if (!m) {
      return { ok: false, status: 400, code: "invalid_request", message: "Malformed Authorization header. Use 'Authorization: Bearer mk_...'." };
    }
    raw = m[1].trim();
  }
  if (!raw) {
    raw = req.headers.get("x-api-key");
    if (raw) raw = raw.trim();
  }
  if (!raw) {
    return { ok: false, status: 401, code: "unauthorized", message: "Missing API key. Provide 'Authorization: Bearer mk_...' or 'X-API-Key: mk_...'." };
  }
  if (!isValidRawKey(raw)) {
    return { ok: false, status: 401, code: "unauthorized", message: "Invalid API key." };
  }

  const keyHash = sha256Hex(raw);
  const record = await prisma.apiKey.findUnique({
    where: { keyHash },
    include: { user: true },
  });

  // Uniform 401: no distinction between unknown / revoked / wrong owner.
  if (!record || record.revokedAt) {
    return { ok: false, status: 401, code: "unauthorized", message: "Invalid or revoked API key." };
  }

  const headerDeviceId = req.headers.get("x-device-id");
  if (headerDeviceId && headerDeviceId.trim() !== record.deviceId) {
    return { ok: false, status: 401, code: "unauthorized", message: "API key is not bound to this device." };
  }

  const scopes = (record.scopes as Scope[]).filter((s) => (VALID_SCOPES as readonly string[]).includes(s));

  let lastUsedWritten = false;
  const updateLastUsed = async () => {
    if (lastUsedWritten) return;
    lastUsedWritten = true;
    try {
      await prisma.apiKey.update({ where: { id: record.id }, data: { lastUsedAt: new Date() } });
    } catch {
      // non-fatal
    }
  };

  return {
    ok: true,
    auth: {
      keyId: record.id,
      userId: record.userId,
      deviceId: record.deviceId,
      deviceName: record.deviceName,
      scopes,
      keyPrefix: record.keyPrefix,
    },
    updateLastUsed,
  };
}

export function hasScope(auth: AuthenticatedApiKey, scope: Scope): boolean {
  return auth.scopes.includes(scope);
}
