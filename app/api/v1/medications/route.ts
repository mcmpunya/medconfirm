import { NextResponse } from "next/server";
import { withApiKey } from "@/lib/api-v1";
import { prisma } from "@/lib/db";
import { dbTimeToHHMM } from "@/lib/time";
import { readJsonBody } from "@/lib/api-v1";
import { validateMedicationInput } from "@/lib/medication-service";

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

export async function GET(req: Request): Promise<NextResponse> {
  return withApiKey(req, "med:read", async (auth) => {
    const url = new URL(req.url);
    const includeInactive = url.searchParams.get("all") === "true";
    const meds = await prisma.medication.findMany({
      where: { userId: auth.userId, ...(includeInactive ? {} : { active: true }) },
      orderBy: [{ slot: "asc" }, { name: "asc" }],
    });
    return NextResponse.json({
      count: meds.length,
      medications: meds.map(serialize),
    });
  });
}

export async function POST(req: Request): Promise<NextResponse> {
  return withApiKey(req, "med:manage", async (auth) => {
    const body = await readJsonBody(req);
    if (!body) {
      return NextResponse.json(
        { error: { code: "invalid_request", message: "Body must be a JSON object." } },
        { status: 400 },
      );
    }
    if (!("name" in body) || !("slot" in body)) {
      return NextResponse.json(
        { error: { code: "invalid_request", message: "name and slot are required." } },
        { status: 400 },
      );
    }
    const v = validateMedicationInput({
      name: String(body.name ?? ""),
      slot: String(body.slot ?? ""),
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
        userId: auth.userId,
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
  });
}
