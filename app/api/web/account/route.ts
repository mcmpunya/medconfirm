import { NextResponse } from "next/server";
import { requireSession, unauthorized } from "@/lib/session";
import { prisma } from "@/lib/db";
import { readJsonBody } from "@/lib/api-v1";
import { isSupportedTimezone } from "@/lib/time";

/** PATCH /api/web/account — update the user's timezone. */
export async function PATCH(req: Request): Promise<NextResponse> {
  const session = await requireSession();
  if (!session.ok) return unauthorized();

  const body = await readJsonBody(req);
  const timezone = String(body?.timezone ?? "").trim();
  if (!isSupportedTimezone(timezone)) {
    return NextResponse.json(
      { error: { code: "invalid_request", message: "Unsupported timezone." } },
      { status: 400 },
    );
  }
  await prisma.user.update({ where: { id: session.userId }, data: { timezone } });
  return NextResponse.json({ timezone });
}
