import { NextResponse } from "next/server";
import { withApiKey } from "@/lib/api-v1";
import { getStatus } from "@/lib/medication-service";

/**
 * GET /api/v1/medications/status?date=YYYY-MM-DD
 * Overdue = scheduled_time + grace_minutes elapsed in the USER's timezone.
 */
export async function GET(req: Request): Promise<NextResponse> {
  return withApiKey(req, "med:read", async (auth) => {
    const date = new URL(req.url).searchParams.get("date");
    const result = await getStatus(auth.userId, date);

    const meds = result.medications;
    const taken = meds.filter((m) => m.taken).length;
    const overdueNames = meds.filter((m) => m.overdue).map((m) => `${m.name} (${m.slot})`);
    const message =
      meds.length === 0
        ? "No active medications scheduled."
        : overdueNames.length > 0
          ? `${taken} of ${meds.length} doses taken today; overdue: ${overdueNames.join(", ")}.`
          : `${taken} of ${meds.length} doses taken today.`;

    return NextResponse.json({
      date: result.date,
      timezone: result.timezone,
      medications: meds,
      message,
    });
  });
}
