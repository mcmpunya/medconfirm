import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { getHistory, type AdherenceMatrix } from "@/lib/medication-service";
import { formatTimeInZone, localDateKey } from "@/lib/time";
import { prisma } from "@/lib/db";

export const dynamic = "force-dynamic";

function dayLabel(dateKey: string): string {
  const d = new Date(dateKey + "T00:00:00.000Z");
  return new Intl.DateTimeFormat("en-GB", { weekday: "narrow", day: "numeric", month: "short" }).format(d);
}

function tooltip(
  cell: AdherenceMatrix["medications"][number]["days"][number],
  medName: string,
  tz: string,
): string {
  if (cell.state === "taken" && cell.takenAt) {
    const t = formatTimeInZone(new Date(cell.takenAt), tz);
    return `${medName}: taken ${t} (${localDateKey(new Date(cell.takenAt), tz)})${
      cell.deviceName ? ` via ${cell.deviceName}` : cell.deviceId ? ` via ${cell.deviceId}` : ""
    }${cell.source ? ` · source ${cell.source}` : ""}`;
  }
  if (cell.state === "missed") return `${medName}: missed`;
  return `${medName}: not scheduled`;
}

export default async function CaregiverPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const { days: daysParam } = await searchParams;
  const days = daysParam === "30" ? 30 : 7;
  const history = await getHistory(session.user.id, days, true);
  const matrix = history.matrix!;
  const tz = history.timezone;

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { name: true, email: true },
  });
  const patientName = user?.name ?? user?.email ?? "Patient";
  const compact = days === 30;
  const s = history.summary;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Caregiver view</h1>
          <p className="mt-1 text-sm text-slate-500">
            Read-only adherence report for {patientName} — exact confirmation times and the device
            that confirmed each dose. Timezone {tz}.
          </p>
        </div>
        <div className="flex rounded-xl border border-slate-300 bg-white p-1">
          <Link
            href="/caregiver?days=7"
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${days === 7 ? "bg-teal-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}
          >
            7 days
          </Link>
          <Link
            href="/caregiver?days=30"
            className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${days === 30 ? "bg-teal-600 text-white" : "text-slate-600 hover:bg-slate-50"}`}
          >
            30 days
          </Link>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Adherence</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{s.adherencePercent}%</p>
          <p className="text-xs text-slate-400">{s.takenSlots}/{s.expectedSlots} slots</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Current streak</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{s.streakDays} {s.streakDays === 1 ? "day" : "days"}</p>
          <p className="text-xs text-slate-400">fully-adherent days</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Missed slots</p>
          <p className="mt-1 text-2xl font-bold text-slate-900">{s.missedSlots}</p>
          <p className="text-xs text-slate-400">in the last {days} days</p>
        </div>
        <div className="card p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Window</p>
          <p className="mt-1 text-sm font-semibold text-slate-900">{history.start} → {history.end}</p>
          <p className="text-xs text-slate-400">scheduled_date in patient timezone</p>
        </div>
      </div>

      <section className="card overflow-x-auto p-5">
        <h2 className="mb-4 text-base font-semibold text-slate-900">Adherence matrix</h2>

        {matrix.medications.length === 0 ? (
          <p className="text-sm text-slate-500">No active medications to report on yet.</p>
        ) : (
          <table className="w-full border-separate border-spacing-1">
            <thead>
              <tr>
                <th className="th w-44">Medication</th>
                {matrix.medications[0].days.map((d) => (
                  <th key={d.date} className="px-1 py-1 text-center text-[10px] font-semibold text-slate-500">
                    {dayLabel(d.date)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {matrix.medications.map((m) => (
                <tr key={m.medicationId}>
                  <td className="td w-44">
                    <span className="font-semibold text-slate-900">{m.name}</span>
                    <span className="ml-1 text-xs text-slate-400">({m.slot})</span>
                  </td>
                  {m.days.map((c) => (
                    <td key={c.date} className="p-0 text-center">
                      {c.state === "taken" && (
                        <span
                          title={tooltip(c, m.name, tz)}
                          className="inline-block rounded bg-emerald-500/90 px-1 py-1 text-[10px] font-semibold text-white"
                        >
                          {compact
                            ? "✓"
                            : c.takenAt
                              ? formatTimeInZone(new Date(c.takenAt), tz)
                              : "✓"}
                        </span>
                      )}
                      {c.state === "missed" && (
                        <span
                          title={tooltip(c, m.name, tz)}
                          className="inline-block h-4 w-4 rounded-full bg-rose-300 ring-1 ring-rose-400"
                        />
                      )}
                      {c.state === "not_scheduled" && (
                        <span title={tooltip(c, m.name, tz)} className="inline-block h-4 w-4 rounded-full bg-slate-200" />
                      )}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        )}

        <div className="mt-4 flex flex-wrap gap-4 text-xs text-slate-500">
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded bg-emerald-500/90" /> taken (hover shows time + device)
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full bg-rose-300 ring-1 ring-rose-400" /> missed
          </span>
          <span className="flex items-center gap-1.5">
            <span className="inline-block h-3 w-3 rounded-full bg-slate-200" /> not scheduled yet
          </span>
        </div>

        {s.missedSlots > 0 && (
          <div className="mt-4 rounded-xl bg-rose-50 p-4">
            <p className="text-sm font-semibold text-rose-800">
              Missed slots in this window ({s.missedSlots})
            </p>
            <ul className="mt-2 space-y-1 text-sm text-rose-700">
              {history.perDay
                .flatMap((d) => d.missed.map((mm) => ({ ...mm, date: d.date })))
                .slice(-10)
                .reverse()
                .map((mm, i) => (
                  <li key={i}>
                    {mm.date} · {mm.name} ({mm.slot})
                  </li>
                ))}
            </ul>
          </div>
        )}
      </section>

      <p className="text-xs leading-5 text-slate-400">
        This view is read-only. Caregiver roles and share links (caregiver_links) are a planned
        extension — the current page shows the signed-in account&apos;s own data for verification.
      </p>
    </div>
  );
}
