import { NextResponse } from "next/server";
import { requireSession, unauthorized } from "@/lib/session";
import { confirmDose } from "@/lib/medication-service";
import { readJsonBody } from "@/lib/api-v1";

/** POST /api/web/confirm — one-click dashboard confirm (source: "web"). */
export async function POST(req: Request): Promise<NextResponse> {
  const session = await requireSession();
  if (!session.ok) return unauthorized();

  const body = await readJsonBody(req);
  if (!body) {
    return NextResponse.json(
      { error: { code: "invalid_request", message: "Body must be a JSON object." } },
      { status: 400 },
    );
  }

  const outcome = await confirmDose(
    session.userId,
    {
      query: body.query === undefined ? undefined : String(body.query),
      medicationId: body.medicationId === undefined ? undefined : String(body.medicationId),
      slot: body.slot === undefined ? undefined : String(body.slot),
      scheduledDate: body.scheduledDate === undefined ? undefined : String(body.scheduledDate),
      note: body.note === undefined ? undefined : String(body.note),
      deviceId: null,
      apiKeyId: null,
    },
    { defaultSource: "web" },
  );

  if (!outcome.ok) {
    return NextResponse.json(
      { error: { code: outcome.code, message: outcome.message, ...(outcome.extra ?? {}) } },
      { status: outcome.httpStatus },
    );
  }

  const med = outcome.medication as { name: string; slot: string };
  return NextResponse.json(
    {
      alreadyLogged: outcome.alreadyLogged,
      medication: outcome.medication,
      log: outcome.log,
      message: outcome.alreadyLogged
        ? `${med.name} was already logged for today.`
        : `${med.name} (${med.slot}) confirmed.`,
    },
    { status: outcome.httpStatus },
  );
}
