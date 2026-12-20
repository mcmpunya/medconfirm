import { redirect } from "next/navigation";
import Link from "next/link";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getStatus } from "@/lib/medication-service";
import { formatDateInZone, formatTimeInZone } from "@/lib/time";
import ConfirmButton from "@/components/confirm-button";

export const dynamic = "force-dynamic";

const SLOT_META: Record<string, { label: string; icon: string; accent: string }> = {
  morning: { label: "Morning", icon: "☀", accent: "bg-amber-100 text-amber-700" },
  afternoon: { label: "Afternoon", icon: "☀", accent: "bg-orange-100 text-orange-700" },
  evening: { label: "Evening", icon: "☾", accent: "bg-indigo-100 text-indigo-700" },
  bedtime: { label: "Bedtime", icon: "☾", accent: "bg-violet-100 text-violet-700" },
};

function StateChip({ state }: { state: string }) {
  const styles: Record<string, string> = {
    taken: "bg-emerald-100 text-emerald-700",
    overdue: "bg-rose-100 text-rose-700",
    upcoming: "bg-sky-100 text-sky-700",
    pending: "bg-slate-100 text-slate-600",
  };
  return (
    <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${styles[state] ?? styles.pending}`}>
      {state === "taken" ? "Taken" : state === "overdue" ? "Overdue" : state === "upcoming" ? "Upcoming" : "Pending"}
    </span>
  );
}

export default async function DashboardPage() {
  const session = await auth();
  if (!session?.user?.id) {
    // Unauthenticated visitors get a landing page (HTTP 200, no redirect).
    return (
      <div className="flex min-h-[70vh] items-center justify-center px-4">
        <div className="max-w-lg text-center">
          <div className="mb-4 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-teal-600 text-3xl font-bold text-white">
            M
          </div>
          <h1 className="text-4xl font-bold tracking-tight text-slate-900">MedConfirm</h1>
          <p className="mt-3 text-base text-slate-600">
            Track scheduled medications, confirm doses by voice or web, and keep caregivers
            informed — without hovering.
          </p>
          <div className="mt-8 flex justify-center gap-3">
            <Link href="/login" className="btn-primary px-6 py-3 text-base">
              Sign in
            </Link>
          </div>
          <p className="mt-6 text-xs leading-5 text-slate-400">
            Scope: adherence logging and schedule reminders only. MedConfirm does not provide
            medical diagnosis, dosing adjustments, or double-up guidance.
          </p>
        </div>
      </div>
    );
  }
  const userId = session.user.id;

  const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, timezone: true } });
  const status = await getStatus(userId, null);

  const meds = status.medications;
  const takenCount = meds.filter((m) => m.taken).length;
  const overdueCount = meds.filter((m) => m.overdue).length;
  const slotOrder = ["morning", "afternoon", "evening", "bedtime"];
  const firstName = (user?.name ?? session.user.email ?? "there").split(" ")[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Good day, {firstName}
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            {formatDateInZone(status.date, status.timezone)} · timezone {status.timezone}
          </p>
        </div>
        <div className="flex gap-2">
          <span className="rounded-full bg-white px-3 py-1.5 text-sm font-semibold text-slate-700 ring-1 ring-slate-200">
            {takenCount}/{meds.length} taken
          </span>
          {overdueCount > 0 && (
            <span className="rounded-full bg-rose-100 px-3 py-1.5 text-sm font-semibold text-rose-700">
              {overdueCount} overdue
            </span>
          )}
        </div>
      </div>

      {meds.length === 0 && (
        <div className="card flex flex-col items-center gap-3 p-10 text-center">
          <p className="text-lg font-semibold text-slate-800">No active medications yet</p>
          <p className="max-w-md text-sm text-slate-500">
            Add your first medication schedule to start tracking daily doses. You can confirm each dose
            here on the web, or by voice through your Xiaozhi device.
          </p>
          <Link href="/medications" className="btn-primary mt-2">
            Add a medication
          </Link>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-2">
        {slotOrder.map((slot) => {
          const items = meds.filter((m) => m.slot === slot);
          if (items.length === 0) return null;
          const meta = SLOT_META[slot];
          return (
            <section key={slot} className="card p-5">
              <div className="mb-4 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
                  <span className={`flex h-7 w-7 items-center justify-center rounded-full text-sm ${meta.accent}`}>
                    {meta.icon}
                  </span>
                  {meta.label}
                </h2>
                <span className="text-xs font-medium text-slate-400">
                  {items.filter((m) => m.taken).length} of {items.length} taken
                </span>
              </div>
              <ul className="space-y-3">
                {items.map((m) => (
                  <li
                    key={m.medicationId}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3.5 ${
                      m.overdue ? "border-rose-200 bg-rose-50" : "border-slate-200 bg-slate-50"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-900">{m.name}</span>
                        {m.dose && <span className="text-xs text-slate-500">{m.dose}</span>}
                        <StateChip state={m.state} />
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {m.scheduledTime ? `Scheduled ${m.scheduledTime}` : "No scheduled time"}
                        {m.scheduledTime && ` · ${m.graceMinutes} min grace`}
                        {m.taken && m.takenAt && (
                          <>
                            {" "}· logged{" "}
                            {formatTimeInZone(new Date(m.takenAt), status.timezone)}
                            {m.deviceName
                              ? ` via ${m.deviceName}`
                              : m.source === "web"
                                ? " via web"
                                : m.source
                                  ? ` via ${m.source}`
                                  : ""}
                          </>
                        )}
                      </p>
                    </div>
                    <ConfirmButton medicationId={m.medicationId} taken={m.taken} />
                  </li>
                ))}
              </ul>
            </section>
          );
        })}
      </div>

      <p className="text-xs leading-5 text-slate-400">
        MedConfirm logs adherence and schedule reminders only — it does not provide medical
        diagnosis, dosing adjustments, or advice on missed doses.
      </p>
    </div>
  );
}
