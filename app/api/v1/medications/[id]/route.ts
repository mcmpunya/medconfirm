import { NextResponse } from "next/server";
import { withApiKey, readJsonBody } from "@/lib/api-v1";
import { prisma } from "@/lib/db";
import { validateMedicationInput } from "@/lib/medication-service";
import { dbTimeToHHMM } from "@/lib/time";

export async function PATCH(
  req: Request,
  ctx: { params: Promise<{ id: string }> },
): Promise<NextResponse> {
  const { id } = await ctx.params;
  return withApiKey(req, "med:manage", async (auth) => {
    const existing = await prisma.medication.findFirst({ where: { id, userId: auth.userId } });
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
    return NextResponse.json({
      medication: {
        id: med.id,
        name: med.name,
        aliases: med.aliases,
        dose: med.dose,
        slot: med.slot,
        scheduledTime: dbTimeToHHMM(med.scheduledTime),
        graceMinutes: med.graceMinutes,
        active: med.active,
        notesReminderId: med.notesReminderId,
        createdAt: med.createdAt.toISOString(),
        updatedAt: med.updatedAt.toISOString(),
      },
    });
  });
}
