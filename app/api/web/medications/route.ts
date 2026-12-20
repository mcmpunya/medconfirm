import { NextResponse } from "next/server";
import { requireSession, unauthorized } from "@/lib/session";
import { prisma } from "@/lib/db";
import { readJsonBody } from "@/lib/api-v1";
import { validateMedicationInput } from "@/lib/medication-service";
import { dbTimeToHHMM } from "@/lib/time";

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

export async function GET(): Promise<NextResponse> {
  const session = await requireSession();
  if (!session.ok) return unauthorized();
  const meds = await prisma.medication.findMany({
    where: { userId: session.userId },
    orderBy: [{ slot: "asc" }, { name: "asc" }],
  });
  return NextResponse.json({ medications: meds.map(serialize) });
}

export async function POST(req: Request): Promise<NextResponse> {
  const session = await requireSession();
  if (!session.ok) return unauthorized();

  const body = await readJsonBody(req);
  if (!body || typeof body.name !== "string" || typeof body.slot !== "string") {
    return NextResponse.json(
      { error: { code: "invalid_request", message: "name and slot are required." } },
      { status: 400 },
    );
  }
  const v = validateMedicationInput({
    name: body.name,
    slot: body.slot,
    aliases: (body.aliases as string[] | string | undefined) ?? [],
    dose: body.dose == null ? null : String(body.dose),
    scheduledTime: body.scheduledTime == null ? null : String(body.scheduledTime),
    graceMinutes: body.graceMinutes === undefined ? undefined : Number(body.graceMinutes),
    notesReminderId: body.notesReminderId == null ? null : String(body.notesReminderId),
  });
  if (!v.ok) {
    return NextResponse.json(
      { error: { code: "invalid_request", message: v.message! } },
      { status: 400 },
    );
  }
  const med = await prisma.medication.create({
    data: {
      userId: session.userId,
      name: v.value!.name!,
      aliases: v.value!.aliases ?? [],
      dose: v.value!.dose ?? null,
      slot: v.value!.slot!,
      scheduledTime: v.value!.scheduledTime ?? null,
      graceMinutes: v.value!.graceMinutes ?? 30,
      notesReminderId: v.value!.notesReminderId ?? null,
      active: true,
    },
  });
  return NextResponse.json({ medication: serialize(med) }, { status: 201 });
}
