import { NextResponse } from "next/server";
import { requireSession, unauthorized } from "@/lib/session";
import { prisma } from "@/lib/db";
import { readJsonBody } from "@/lib/api-v1";
import { generateRawApiKey, sha256Hex, VALID_SCOPES } from "@/lib/api-key";

const KEY_PREFIX_DISPLAY_LEN = 11; // "mk_" + 8 chars

function serialize(k: {
  id: string; keyPrefix: string; deviceId: string; deviceName: string; scopes: string[];
  revokedAt: Date | null; lastUsedAt: Date | null; createdAt: Date;
}) {
  return {
    id: k.id,
    keyPrefix: k.keyPrefix,
    deviceId: k.deviceId,
    deviceName: k.deviceName,
    scopes: k.scopes,
    revokedAt: k.revokedAt?.toISOString() ?? null,
    lastUsedAt: k.lastUsedAt?.toISOString() ?? null,
    createdAt: k.createdAt.toISOString(),
    status: k.revokedAt ? "revoked" : "active",
  };
}

export async function GET(): Promise<NextResponse> {
  const session = await requireSession();
  if (!session.ok) return unauthorized();
  const keys = await prisma.apiKey.findMany({
    where: { userId: session.userId },
    orderBy: { createdAt: "desc" },
  });
  return NextResponse.json({ apiKeys: keys.map(serialize) });
}

/**
 * POST /api/web/keys — create a device-bound API key.
 * Body: { deviceId, deviceName, scopes: string[] }
 * The raw key is returned ONCE and never stored (only its SHA-256 hash).
 */
export async function POST(req: Request): Promise<NextResponse> {
  const session = await requireSession();
  if (!session.ok) return unauthorized();

  const body = await readJsonBody(req);
  const deviceId = String(body?.deviceId ?? "").trim();
  const deviceName = String(body?.deviceName ?? "").trim();
  const scopes = Array.isArray(body?.scopes) ? body!.scopes.map(String) : [];

  if (!/^[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}$/.test(deviceId)) {
    return NextResponse.json(
      {
        error: {
          code: "invalid_request",
          message: "deviceId is required: 2-64 chars, letters/digits/dot/dash/underscore (e.g. xiaozhi-living-room).",
        },
      },
      { status: 400 },
    );
  }
  if (deviceName.length < 1 || deviceName.length > 100) {
    return NextResponse.json(
      { error: { code: "invalid_request", message: "deviceName is required (1-100 characters)." } },
      { status: 400 },
    );
  }
  if (scopes.length === 0) {
    return NextResponse.json(
      { error: { code: "invalid_request", message: "Select at least one scope." } },
      { status: 400 },
    );
  }
  const invalid = scopes.filter((s) => !(VALID_SCOPES as readonly string[]).includes(s));
  if (invalid.length > 0) {
    return NextResponse.json(
      { error: { code: "invalid_request", message: `Invalid scopes: ${invalid.join(", ")}` } },
      { status: 400 },
    );
  }

  const raw = generateRawApiKey();
  const key = await prisma.apiKey.create({
    data: {
      userId: session.userId,
      keyHash: sha256Hex(raw),
      keyPrefix: raw.slice(0, KEY_PREFIX_DISPLAY_LEN),
      deviceId,
      deviceName,
      scopes,
    },
  });

  return NextResponse.json(
    {
      apiKey: serialize(key),
      rawKey: raw, // shown exactly once
    },
    { status: 201 },
  );
}
