import { Prisma, Slot } from "@prisma/client";
import { prisma } from "@/lib/db";
import {
  DEFAULT_TIMEZONE,
  dateKeyToDate,
  dateKeyMinusDays,
  dateToKey,
  dbTimeToHHMM,
  doseState,
  formatTimeInZone,
  localDateKey,
  resolveTimezone,
  todayKey,
} from "@/lib/time";

export const SLOTS: Slot[] = ["morning", "afternoon", "evening", "bedtime"];
export const VALID_SOURCES = ["xiaozhi", "web", "caregiver"] as const;
export type Source = (typeof VALID_SOURCES)[number];

export interface ConfirmInput {
  query?: string;
  medicationId?: string;
  slot?: string;
  scheduledDate?: string;
  takenAt?: string;
  source?: string;
  note?: string;
  deviceId?: string | null;
  apiKeyId?: string | null;
}

export type ConfirmOutcome =
  | { ok: true; alreadyLogged: boolean; medication: unknown; log: unknown; httpStatus: 200 | 201 }
  | { ok: false; httpStatus: number; code: string; message: string; extra?: Record<string, unknown> };

export type MedicationRow = {
  id: string;
  name: string;
  aliases: string[];
  dose: string | null;
  slot: Slot;
  scheduledTime: string | null;
  graceMinutes: number;
  active: boolean;
  notesReminderId: string | null;
  createdAt: Date;
};

export function toMedicationRow(m: {
  id: string;
  name: string;
  aliases: string[];
  dose: string | null;
  slot: Slot;
  scheduledTime: Date | null;
  graceMinutes: number;
  active: boolean;
  notesReminderId: string | null;
  createdAt: Date;
}): MedicationRow {
  return { ...m, scheduledTime: dbTimeToHHMM(m.scheduledTime) };
}

// ---------- Medication CRUD validation ----------

export interface MedicationInput {
  name?: string;
  aliases?: string[] | string;
  dose?: string | null;
  slot?: string;
  scheduledTime?: string | null;
  graceMinutes?: number;
  active?: boolean;
  notesReminderId?: string | null;
}

export function parseAliases(v: string[] | string | undefined): string[] {
  if (v == null) return [];
  const list = Array.isArray(v) ? v : v.split(",").map((s) => s.trim()).filter(Boolean);
  return Array.from(new Set(list.map((s) => s.toLowerCase())));
}

export function validateMedicationInput(input: MedicationInput): {
  ok: boolean; message?: string; value?: {
    name?: string; aliases?: string[]; dose?: string | null; slot?: Slot;
    scheduledTime?: Date | null; graceMinutes?: number; active?: boolean; notesReminderId?: string | null;
  };
} {
  const out: NonNullable<ReturnType<typeof validateMedicationInput>["value"]> = {};

  if (input.name !== undefined) {
    const name = String(input.name).trim();
    if (name.length < 1 || name.length > 200) return { ok: false, message: "name must be 1-200 characters" };
    out.name = name;
  }
  if (input.aliases !== undefined) out.aliases = parseAliases(input.aliases);
  if (input.dose !== undefined) {
    const dose = input.dose == null || input.dose === "" ? null : String(input.dose).trim();
    if (dose && dose.length > 100) return { ok: false, message: "dose must be at most 100 characters" };
    out.dose = dose;
  }
  if (input.slot !== undefined) {
    if (!SLOTS.includes(input.slot as Slot)) {
      return { ok: false, message: `slot must be one of: ${SLOTS.join(", ")}` };
    }
    out.slot = input.slot as Slot;
  }
  if (input.scheduledTime !== undefined) {
    const hhmm = input.scheduledTime == null || input.scheduledTime === "" ? null : String(input.scheduledTime);
    if (hhmm) {
      const m = /^([01]?\d|2[0-3]):([0-5]\d)(:[0-5]\d)?$/.exec(hhmm.trim());
      if (!m) return { ok: false, message: "scheduledTime must be HH:MM (local wall-clock time)" };
      out.scheduledTime = new Date(1970, 0, 1, Number(m[1]), Number(m[2]), 0);
    } else {
      out.scheduledTime = null;
    }
  }
  if (input.graceMinutes !== undefined) {
    const g = Number(input.graceMinutes);
    if (!Number.isFinite(g) || g < 0 || g > 24 * 60 || !Number.isInteger(g)) {
      return { ok: false, message: "graceMinutes must be an integer between 0 and 1440" };
    }
    out.graceMinutes = g;
  }
  if (input.active !== undefined) out.active = Boolean(input.active);
  if (input.notesReminderId !== undefined) {
    const v = input.notesReminderId == null || input.notesReminderId === "" ? null : String(input.notesReminderId);
    if (v && !/^[0-9a-fA-F-]{10,64}$/.test(v)) return { ok: false, message: "notesReminderId must be a UUID-like identifier" };
    out.notesReminderId = v;
  }
  return { ok: true, value: out };
}

// ---------- Dose confirmation (PRD §4 POST /medications/confirm) ----------

export async function confirmDose(
  userId: string,
  input: ConfirmInput,
  opts: { defaultSource: Source },
): Promise<ConfirmOutcome> {
  // 1. Validate scalar inputs.
  const tzRow = await prisma.user.findUnique({ where: { id: userId }, select: { timezone: true } });
  const tz = resolveTimezone(tzRow?.timezone);

  let scheduledDateKey: string;
  if (input.scheduledDate) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(input.scheduledDate)) {
      return { ok: false, httpStatus: 400, code: "invalid_request", message: "scheduledDate must be YYYY-MM-DD" };
    }
    scheduledDateKey = input.scheduledDate;
  } else {
    scheduledDateKey = todayKey(tz);
  }

  let takenAt = new Date();
  if (input.takenAt) {
    const t = new Date(input.takenAt);
    if (isNaN(t.getTime())) {
      return { ok: false, httpStatus: 400, code: "invalid_request", message: "takenAt must be an ISO-8601 timestamp" };
    }
    takenAt = t;
  }

  let source: Source = opts.defaultSource;
  if (input.source !== undefined && input.source !== "") {
    if (!(VALID_SOURCES as readonly string[]).includes(input.source)) {
      return { ok: false, httpStatus: 400, code: "invalid_request", message: `source must be one of: ${VALID_SOURCES.join(", ")}` };
    }
    source = input.source as Source;
  }

  const note = input.note == null ? null : String(input.note).slice(0, 500);

  // 2. Resolve the medication.
  const meds = await prisma.medication.findMany({
    where: { userId },
    orderBy: [{ active: "desc" }, { createdAt: "asc" }],
  });

  let medication: (typeof meds)[number] | null = null;

  if (input.medicationId) {
    medication = meds.find((m) => m.id === input.medicationId) ?? null;
    if (!medication) {
      return { ok: false, httpStatus: 404, code: "not_found", message: "Medication not found for this account." };
    }
  } else if (input.query && input.query.trim()) {
    const q = input.query.trim().toLowerCase();
    const exact = meds.filter(
      (m) => m.name.toLowerCase() === q || m.aliases.some((a) => a.toLowerCase() === q),
    );
    let pool = exact;
    if (pool.length === 0) {
      pool = meds.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.aliases.some((a) => a.toLowerCase().includes(q)) ||
          q.includes(m.name.toLowerCase()),
      );
    }
    if (pool.length === 1) medication = pool[0];
    else if (pool.length > 1) {
      return {
        ok: false,
        httpStatus: 409,
        code: "ambiguous_match",
        message: "Multiple medications match. Specify medicationId, or the full name.",
        extra: {
          ambiguous: pool.map((m) => ({ id: m.id, name: m.name, slot: m.slot, aliases: m.aliases })),
        },
      };
    } else {
      return { ok: false, httpStatus: 404, code: "not_found", message: `No medication matches "${input.query}".` };
    }
  } else if (input.slot) {
    if (!SLOTS.includes(input.slot as Slot)) {
      return { ok: false, httpStatus: 400, code: "invalid_request", message: `slot must be one of: ${SLOTS.join(", ")}` };
    }
    const pool = meds.filter((m) => m.slot === input.slot);
    if (pool.length === 1) medication = pool[0];
    else if (pool.length > 1) {
      return {
        ok: false,
        httpStatus: 409,
        code: "ambiguous_match",
        message: `Multiple medications in the ${input.slot} slot. Specify medicationId or name.`,
        extra: {
          ambiguous: pool.map((m) => ({ id: m.id, name: m.name, slot: m.slot, aliases: m.aliases })),
        },
      };
    } else {
      return { ok: false, httpStatus: 404, code: "not_found", message: `No medication found for slot "${input.slot}".` };
    }
  } else {
    return { ok: false, httpStatus: 400, code: "invalid_request", message: "Provide one of: query, medicationId, or slot." };
  }

  // 3. Idempotency check (PRD: unique on user/med/date/slot).
  const scheduledDate = dateKeyToDate(scheduledDateKey);
  const existing = await prisma.medicationLog.findUnique({
    where: {
      userId_medicationId_scheduledDate_slot: {
        userId,
        medicationId: medication.id,
        scheduledDate,
        slot: medication.slot,
      },
    },
  });
  if (existing) {
    return { ok: true, alreadyLogged: true, medication: serializeMedication(medication), log: serializeLog(existing, tz), httpStatus: 200 };
  }

  // 4. Append to the ledger.
  try {
    const log = await prisma.medicationLog.create({
      data: {
        userId,
        medicationId: medication.id,
        apiKeyId: input.apiKeyId ?? null,
        deviceId: input.deviceId ?? null,
        slot: medication.slot,
        scheduledDate,
        takenAt,
        source,
        note,
      },
    });
    return { ok: true, alreadyLogged: false, medication: serializeMedication(medication), log: serializeLog(log, tz), httpStatus: 201 };
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      // concurrent retry: return existing
      const existing2 = await prisma.medicationLog.findUnique({
        where: {
          userId_medicationId_scheduledDate_slot: {
            userId,
            medicationId: medication.id,
            scheduledDate,
            slot: medication.slot,
          },
        },
      });
      if (existing2) {
        return { ok: true, alreadyLogged: true, medication: serializeMedication(medication), log: serializeLog(existing2, tz), httpStatus: 200 };
      }
    }
    throw e;
  }
}

// ---------- Daily status (PRD §4 GET /medications/status) ----------

export interface StatusItem {
  medicationId: string;
  name: string;
  aliases: string[];
  dose: string | null;
  slot: string;
  scheduledTime: string | null;
  graceMinutes: number;
  taken: boolean;
  takenAt: string | null;
  deviceId: string | null;
  deviceName: string | null;
  source: string | null;
  state: "taken" | "overdue" | "upcoming" | "pending";
  overdue: boolean;
}

export async function getStatus(
  userId: string,
  dateParam: string | null,
): Promise<{ date: string; timezone: string; medications: StatusItem[] }> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const tz = resolveTimezone(user?.timezone);
  const dateKey = dateParam && /^\d{4}-\d{2}-\d{2}$/.test(dateParam) ? dateParam : todayKey(tz);

  const meds = await prisma.medication.findMany({
    where: { userId, active: true },
    orderBy: [{ slot: "asc" }, { name: "asc" }],
  });
  const logs = await prisma.medicationLog.findMany({
    where: { userId, scheduledDate: dateKeyToDate(dateKey) },
  });
  const keys = await prisma.apiKey.findMany({ where: { userId }, select: { deviceId: true, deviceName: true } });
  const deviceNameById = new Map(keys.map((k) => [k.deviceId, k.deviceName]));

  const now = new Date();
  const items: StatusItem[] = meds.map((m) => {
    const log = logs.find((l) => l.medicationId === m.id);
    const scheduledTime = dbTimeToHHMM(m.scheduledTime);
    const state = doseState({ taken: !!log, scheduledHHMM: scheduledTime, graceMinutes: m.graceMinutes, now, timeZone: tz });
    return {
      medicationId: m.id,
      name: m.name,
      aliases: m.aliases,
      dose: m.dose,
      slot: m.slot,
      scheduledTime,
      graceMinutes: m.graceMinutes,
      taken: !!log,
      takenAt: log ? log.takenAt.toISOString() : null,
      deviceId: log?.deviceId ?? null,
      deviceName: log?.deviceId ? deviceNameById.get(log.deviceId) ?? null : null,
      source: log?.source ?? null,
      state,
      overdue: state === "overdue",
    };
  });
  return { date: dateKey, timezone: tz, medications: items };
}

// ---------- Adherence history (PRD §4 GET /medications/history) ----------

export interface HistoryDay {
  date: string;
  expected: number;
  taken: number;
  missed: { medicationId: string; name: string; slot: string }[];
}

export interface HistoryResult {
  timezone: string;
  days: number;
  start: string;
  end: string;
  summary: {
    expectedSlots: number;
    takenSlots: number;
    adherencePercent: number;
    streakDays: number;
    missedSlots: number;
  };
  perDay: HistoryDay[];
  matrix?: AdherenceMatrix;
}

export interface AdherenceMatrix {
  medications: {
    medicationId: string;
    name: string;
    dose: string | null;
    slot: string;
    days: {
      date: string;
      state: "taken" | "missed" | "not_scheduled";
      takenAt: string | null;
      deviceId: string | null;
      deviceName: string | null;
      source: string | null;
    }[];
  }[];
}

export async function getHistory(
  userId: string,
  daysParam: number,
  withMatrix = false,
): Promise<HistoryResult> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const tz = resolveTimezone(user?.timezone);
  const days = Math.min(Math.max(Math.floor(daysParam), 1), 90);

  const today = todayKey(tz);
  const start = dateKeyMinusDays(today, days - 1);
  const startDate = dateKeyToDate(start);
  const endDate = dateKeyToDate(today);

  const meds = await prisma.medication.findMany({
    where: { userId },
    orderBy: [{ slot: "asc" }, { name: "asc" }],
  });
  const logs = await prisma.medicationLog.findMany({
    where: { userId, scheduledDate: { gte: startDate, lte: endDate } },
    orderBy: { scheduledDate: "asc" },
  });
  const keys = await prisma.apiKey.findMany({ where: { userId }, select: { deviceId: true, deviceName: true } });
  const deviceNameById = new Map(keys.map((k) => [k.deviceId, k.deviceName]));

  // Build day keys from start..today (as date objects for comparisons).
  const dayKeys: string[] = [];
  {
    let cur = startDate;
    while (cur <= endDate) {
      dayKeys.push(dateToKey(cur));
      const d = new Date(cur);
      d.setUTCDate(d.getUTCDate() + 1);
      cur = d;
    }
  }

  const logBy = new Map<string, (typeof logs)[number]>();
  for (const l of logs) logBy.set(`${l.medicationId}|${dateToKey(l.scheduledDate)}`, l);

  // Expected slots: med must be active today, and (for past days) created before end of that day.
  const perDay: HistoryDay[] = dayKeys.map((key) => {
    const dayEnd = new Date(dateKeyToDate(key).getTime() + 24 * 3600 * 1000 - 1);
    const dayMeds = meds.filter((m) => m.active && m.createdAt <= dayEnd);
    const missed: HistoryDay["missed"] = [];
    let taken = 0;
    for (const m of dayMeds) {
      const l = logBy.get(`${m.id}|${key}`);
      if (l) taken++;
      else if (key !== today) missed.push({ medicationId: m.id, name: m.name, slot: m.slot });
      // today not-yet-taken slots are not "missed" — the day is still in progress
    }
    return { date: key, expected: dayMeds.length, taken, missed };
  });

  const expectedSlots = perDay.reduce((s, d) => s + d.expected, 0);
  const takenSlots = perDay.reduce((s, d) => s + d.taken, 0);
  const missedSlots = perDay.reduce((s, d) => s + d.missed.length, 0);
  const adherencePercent = expectedSlots === 0 ? 0 : Math.round((takenSlots / expectedSlots) * 1000) / 10;

  // Streak: consecutive fully-adherent days ending today; if today incomplete so far,
  // start counting from yesterday (today can still extend the streak later).
  let streakDays = 0;
  let idx = perDay.length - 1;
  if (perDay[idx] && perDay[idx].expected > 0 && perDay[idx].taken < perDay[idx].expected && idx > 0) {
    idx -= 1;
  }
  for (let i = idx; i >= 0; i--) {
    const d = perDay[i];
    if (d.expected === 0) continue; // neutral day: does not break the streak
    if (d.taken === d.expected) streakDays++;
    else break;
  }

  const result: HistoryResult = {
    timezone: tz,
    days,
    start,
    end: today,
    summary: { expectedSlots, takenSlots, adherencePercent, streakDays, missedSlots },
    perDay,
  };

  if (withMatrix) {
    const activeMeds = meds.filter((m) => m.active);
    result.matrix = {
      medications: activeMeds.map((m) => ({
        medicationId: m.id,
        name: m.name,
        dose: m.dose,
        slot: m.slot,
        days: dayKeys.map((key) => {
          const dayEnd = new Date(dateKeyToDate(key).getTime() + 24 * 3600 * 1000 - 1);
          if (m.createdAt > dayEnd) {
            return { date: key, state: "not_scheduled" as const, takenAt: null, deviceId: null, deviceName: null, source: null };
          }
          const l = logBy.get(`${m.id}|${key}`);
          if (l) {
            return {
              date: key,
              state: "taken" as const,
              takenAt: l.takenAt.toISOString(),
              deviceId: l.deviceId,
              deviceName: l.deviceId ? deviceNameById.get(l.deviceId) ?? null : null,
              source: l.source,
            };
          }
          return {
            date: key,
            state: (key === today ? "not_scheduled" : "missed") as "missed",
            takenAt: null,
            deviceId: null,
            deviceName: null,
            source: null,
          };
        }),
      })),
    };
  }
  return result;
}

// ---------- serializers ----------

function serializeMedication(m: {
  id: string; name: string; aliases: string[]; dose: string | null; slot: Slot;
  scheduledTime: Date | null; graceMinutes: number; active: boolean; notesReminderId: string | null;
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
  };
}

export function serializeLog(l: {
  id: bigint; userId: string; medicationId: string; apiKeyId: string | null; deviceId: string | null;
  slot: Slot; scheduledDate: Date; takenAt: Date; source: string; note: string | null; createdAt: Date;
}, tz: string) {
  return {
    id: l.id.toString(),
    medicationId: l.medicationId,
    slot: l.slot,
    scheduledDate: dateToKey(l.scheduledDate),
    takenAt: l.takenAt.toISOString(),
    takenAtLocal: `${localDateKey(l.takenAt, tz)}T${formatTimeInZone(l.takenAt, tz)}`,
    source: l.source,
    note: l.note,
    deviceId: l.deviceId,
  };
}

export { DEFAULT_TIMEZONE };
