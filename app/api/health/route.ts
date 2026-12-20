import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { logServerError } from "@/lib/errors";

export const dynamic = "force-dynamic";

/** GET /api/health — DB readiness check (public). */
export async function GET(): Promise<NextResponse> {
  const startedAt = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({
      status: "ok",
      db: "up",
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    });
  } catch (err) {
    logServerError("health", err);
    return NextResponse.json(
      {
        status: "degraded",
        db: "down",
        timestamp: new Date().toISOString(),
      },
      { status: 503 },
    );
  }
}
