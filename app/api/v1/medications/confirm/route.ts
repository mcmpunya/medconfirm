import { NextResponse } from "next/server";
import { withApiKey, readJsonBody } from "@/lib/api-v1";
import { confirmDose } from "@/lib/medication-service";

/**
 * POST /api/v1/medications/confirm
 * Body: { query?, medicationId?, slot?, scheduledDate?, takenAt?, source?, note? }
 * - Matches medicationId, or case-insensitive name/aliases (via `query`), or slot.
 * - Multiple matches -> 409 { ambiguous: [...] } (bridge should ask a 1-line clarification).
 * - Duplicate confirmation for the same (medication, scheduled_date, slot) -> 200 alreadyLogged.
 * - Fresh confirmation -> 201.
 * `message` is kept concise so a Xiaozhi bridge can speak it directly (PRD §6).
 */
export async function POST(req: Request): Promise<NextResponse> {
  return withApiKey(req, "med:confirm", async (auth) => {
    const body = await readJsonBody(req);
    if (!body) {
      return NextResponse.json(
        { error: { code: "invalid_request", message: "Body must be a JSON object." } },
        { status: 400 },
      );
    }

    const outcome = await confirmDose(
      auth.userId,
      {
        query: body.query === undefined ? undefined : String(body.query),
        medicationId: body.medicationId === undefined ? undefined : String(body.medicationId),
        slot: body.slot === undefined ? undefined : String(body.slot),
        scheduledDate: body.scheduledDate === undefined ? undefined : String(body.scheduledDate),
        takenAt: body.takenAt === undefined ? undefined : String(body.takenAt),
        source: body.source === undefined ? undefined : String(body.source),
        note: body.note === undefined ? undefined : String(body.note),
        // Device-bound key: the confirmation is attributed to the key's device.
        apiKeyId: auth.keyId,
        deviceId: auth.deviceId,
      },
      { defaultSource: "xiaozhi" },
    );

    if (!outcome.ok) {
      return NextResponse.json(
        { error: { code: outcome.code, message: outcome.message, ...(outcome.extra ?? {}) } },
        { status: outcome.httpStatus },
      );
    }

    const med = outcome.medication as { name: string; slot: string };
    const message = outcome.alreadyLogged
      ? `${med.name} (${med.slot}) was already logged for this date. No changes made.`
      : `${med.name} (${med.slot}) confirmed.`;

    return NextResponse.json(
      {
        alreadyLogged: outcome.alreadyLogged,
        medication: outcome.medication,
        log: outcome.log,
        message,
      },
      { status: outcome.httpStatus },
    );
  });
}
