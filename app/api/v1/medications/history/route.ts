import { NextResponse } from "next/server";
import { withApiKey } from "@/lib/api-v1";
import { getHistory } from "@/lib/medication-service";

/**
 * GET /api/v1/medications/history?days=7
 * Adherence summary for caregiver verification: percentage, streaks, missed slots.
 */
export async function GET(req: Request): Promise<NextResponse> {
  return withApiKey(req, "med:read", async (auth) => {
    const daysParam = new URL(req.url).searchParams.get("days");
    const days = daysParam ? Number(daysParam) : 7;
    const result = await getHistory(auth.userId, Number.isFinite(days) ? days : 7);

    const s = result.summary;
    const message =
      s.expectedSlots === 0
        ? "No scheduled doses in this window."
        : `${result.days}-day adherence ${s.adherencePercent}%; streak ${s.streakDays} day(s); ${s.missedSlots} missed slot(s).`;

    return NextResponse.json({
      timezone: result.timezone,
      days: result.days,
      start: result.start,
      end: result.end,
      summary: s,
      perDay: result.perDay,
      message,
    });
  });
}
