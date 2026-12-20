// Timezone-correct date/time helpers.
//
// Rules (PRD §7):
// - `scheduled_date` is the user's LOCAL calendar date (never UTC date rollover).
// - Overdue checks compare local wall-clock time in the user's timezone
//   against `scheduled_time + grace_minutes`.
//
// Dates are stored as Postgres `date`. To keep Prisma <-> PG round-trips
// stable we always materialise a date-key as `new Date(key + "T00:00:00.000Z")`
// (UTC midnight) and re-extract the key with toISOString().slice(0, 10).

export const DEFAULT_TIMEZONE = "Asia/Kuala_Lumpur";

export function isSupportedTimezone(tz: string | null | undefined): boolean {
  if (!tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export function resolveTimezone(tz: string | null | undefined): string {
  return isSupportedTimezone(tz) ? (tz as string) : DEFAULT_TIMEZONE;
}

/** YYYY-MM-DD calendar key for an instant, in the given timezone. */
export function localDateKey(date: Date, timeZone: string): string {
  // en-CA yields ISO-like YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", { timeZone }).format(date);
}

/** Key for "now" in a timezone. */
export function todayKey(timeZone: string): string {
  return localDateKey(new Date(), timeZone);
}

/** Key for the date N days before the given date-key (calendar arithmetic). */
export function dateKeyMinusDays(key: string, days: number): string {
  const d = new Date(key + "T00:00:00.000Z");
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

export function dateKeyToDate(key: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(key)) throw new Error("invalid date key: " + key);
  return new Date(key + "T00:00:00.000Z");
}

export function dateToKey(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** List of date-keys [startKey .. endKey] inclusive. */
export function dateKeyRange(startKey: string, endKey: string): string[] {
  const out: string[] = [];
  let cur = startKey;
  while (cur <= endKey) {
    out.push(cur);
    const d = dateKeyToDate(cur);
    d.setUTCDate(d.getUTCDate() + 1);
    cur = dateToKey(d);
  }
  return out;
}

/** Local wall-clock minutes since midnight for an instant, in the timezone. */
export function localMinutesOfDay(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
  const [h, m] = parts.split(":").map(Number);
  return h * 60 + m;
}

/** Local HH:MM string for an instant, in the timezone. */
export function localTimeString(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

/** Parse "HH:MM" or "HH:MM:SS" into minutes since midnight. Returns null if invalid. */
export function parseTimeToMinutes(time: string | null | undefined): number | null {
  if (!time) return null;
  const m = /^(?:([01]?\d|2[0-3])):([0-5]\d)(?::([0-5]\d))?$/.exec(time.trim());
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]);
}

/** Convert a Prisma @db.Time Date (UTC-based) to "HH:MM" string. */
export function dbTimeToHHMM(t: Date | null | undefined): string | null {
  if (!t) return null;
  const iso = t.toISOString(); // 1970-01-01THH:MM:SSZ by convention
  return iso.slice(11, 16);
}

/** Convert "HH:MM" to a Prisma @db.Time Date (UTC midnight + minutes). */
export function hhmmToDate(hhmm: string): Date {
  const mins = parseTimeToMinutes(hhmm);
  if (mins == null) throw new Error("invalid time: " + hhmm);
  return new Date(1970, 0, 1, Math.floor(mins / 60), mins % 60, 0);
}

export type DoseState = "taken" | "overdue" | "upcoming" | "pending";

export interface OverdueInput {
  taken: boolean;
  scheduledHHMM: string | null; // "HH:MM" wall-clock in user's tz
  graceMinutes: number;
  now: Date;
  timeZone: string;
}

export function doseState(input: OverdueInput): DoseState {
  if (input.taken) return "taken";
  const sched = parseTimeToMinutes(input.scheduledHHMM);
  if (sched == null) return "pending"; // no scheduled time: never overdue
  const nowMins = localMinutesOfDay(input.now, input.timeZone);
  if (nowMins > sched + input.graceMinutes) return "overdue";
  if (nowMins >= sched) return "pending"; // inside grace window
  return "upcoming";
}

/** Human label for an ISO instant rendered in a timezone (e.g. "08:04"). */
export function formatTimeInZone(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(date);
}

/** e.g. "Sat, 20 Dec 2026" */
export function formatDateInZone(dateKey: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(dateKeyToDate(dateKey));
}
