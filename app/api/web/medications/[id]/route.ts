import { NextResponse } from "next/server";
import { requireSession, unauthorized } from "@/lib/session";
import { prisma } from "@/lib/db";
import { readJsonBody } from "@/lib/api-v1";
import { validateMedicationInput } from "@/lib/medication-service";
import { dbTimeToHHMM } from "@/lib/time";

type Params = { params: Promise<{ id: string }> };

function serialize(m: {
  id: string; name: string; aliases: string[]; dose: string | null; slot: string;
  scheduledTime: Date | null; graceMinutes: number; active: boolean; notesReminderId: string | null;
  createdAt: Date; updatedAt: Date;
}) {
  return {
    id: m.id,
    name: m.name,
    aliases: m.aliases,
    dose: m.dose,
    slot: m.slot,
    scheduledTime: dbTimeToHHMM(m.scheduledTime),
    graceMinutes: m.graceMinutes,
    active: m.active,
    notesReminderId: m.notesReminderId,
    createdAt: m.createdAt.toISOString(),
    updatedAt: m.updatedAt.toISOString(),
  };
}

export async function PATCH(req: Request, ctx: Params): Promise<NextResponse> {
  const { id } = await ctx.params;
  const session = await requireSession();
  if (!session.ok) return unauthorized();

  const existing = await prisma.medication.findFirst({ where: { id, userId: session.userId } });
  if (!existing) {
    return NextResponse.json(
      { error: { code: "not_found", message: "Medication not found for this account." } },
      { status: 404 },
    );
  }

  const body = await readJsonBody(req);
  if (!body) {
    return NextResponse.json(
      { error: { code: "invalid_request", message: "Body must be a JSON object." } },
      { status: 400 },
    );
  }
  const v = validateMedicationInput({
    name: body.name === undefined ? undefined : String(body.name ?? ""),
    slot: body.slot === undefined ? undefined : String(body.slot),
    aliases: body.aliases as string[] | string | undefined,
    dose: body.dose === undefined ? undefined : body.dose == null ? null : String(body.dose),
    scheduledTime:
      body.scheduledTime === undefined ? undefined : body.scheduledTime == null ? null : String(body.scheduledTime),
    graceMinutes: body.graceMinutes === undefined ? undefined : Number(body.graceMinutes),
    active: body.active === undefined ? undefined : Boolean(body.active),
    notesReminderId:
      body.notesReminderId === undefined ? undefined : body.notesReminderId == null ? null : String(body.notesReminderId),
  });
  if (!v.ok) {
    return NextResponse.json(
      { error: { code: "invalid_request", message: v.message! } },
      { status: 400 },
    );
  }
  const med = await prisma.medication.update({ where: { id }, data: v.value! });
  return NextResponse.json({ medication: serialize(med) });
}

/**
 * DELETE only when the medication has no logged history — the adherence ledger
 * is append-only, so medications with history must be archived (PATCH active=false)
 * instead of deleted.
 */
export async function DELETE(_req: Request, ctx: Params): Promise<NextResponse> {
  const { id } = await ctx.params;
  const session = await requireSession();
  if (!session.ok) return unauthorized();

  const existing = await prisma.medication.findFirst({ where: { id, userId: session.userId } });
  if (!existing) {
    return NextResponse.json(
      { error: { code: "not_found", message: "Medication not found for this account." } },
      { status: 404 },
    );
  }
  const logCount = await prisma.medicationLog.count({ where: { medicationId: id } });
  if (logCount > 0) {
    return NextResponse.json(
      {
        error: {
          code: "conflict",
          message: `This medication has ${logCount} logged dose(s). Archive it (set active=false) to preserve the adherence ledger.`,
        },
      },
      { status: 409 },
    );
  }
  await prisma.medication.delete({ where: { id } });
  return NextResponse.json({ deleted: true });
}
