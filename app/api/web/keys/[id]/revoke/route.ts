import { NextResponse } from "next/server";
import { requireSession, unauthorized } from "@/lib/session";
import { prisma } from "@/lib/db";

type Params = { params: Promise<{ id: string }> };

/** POST /api/web/keys/[id]/revoke — revoke a device-bound API key. */
export async function POST(_req: Request, ctx: Params): Promise<NextResponse> {
  const { id } = await ctx.params;
  const session = await requireSession();
  if (!session.ok) return unauthorized();

  const existing = await prisma.apiKey.findFirst({ where: { id, userId: session.userId } });
  if (!existing) {
    return NextResponse.json(
      { error: { code: "not_found", message: "API key not found for this account." } },
      { status: 404 },
    );
  }
  if (existing.revokedAt) {
    return NextResponse.json({ revoked: true, alreadyRevoked: true });
  }
  await prisma.apiKey.update({ where: { id }, data: { revokedAt: new Date() } });
  return NextResponse.json({ revoked: true });
}
