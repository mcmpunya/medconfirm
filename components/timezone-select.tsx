"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

const ZONES = [
  "Asia/Kuala_Lumpur",
  "Asia/Singapore",
  "Asia/Shanghai",
  "Asia/Hong_Kong",
  "Asia/Taipei",
  "Asia/Tokyo",
  "Asia/Kolkata",
  "Asia/Dubai",
  "Australia/Sydney",
  "Europe/London",
  "Europe/Berlin",
  "America/New_York",
  "America/Chicago",
  "America/Los_Angeles",
  "UTC",
];

export default function TimezoneSelect({ current }: { current: string }) {
  const router = useRouter();
  const [tz, setTz] = useState(ZONES.includes(current) ? current : "Asia/Kuala_Lumpur");
  const [state, setState] = useState<"idle" | "saving" | "saved" | "error">("idle");

  async function save() {
    setState("saving");
    const res = await fetch("/api/web/account", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ timezone: tz }),
    });
    if (res.ok) {
      setState("saved");
      router.refresh();
      setTimeout(() => setState("idle"), 2000);
    } else {
      setState("error");
    }
  }

  return (
    <div className="card p-5">
      <h2 className="mb-1 text-base font-semibold text-slate-900">Account timezone</h2>
      <p className="mb-4 text-sm text-slate-500">
        Scheduled dates and overdue checks are computed in your timezone (never UTC rollover).
      </p>
      <div className="flex gap-2">
        <select className="input max-w-xs" value={tz} onChange={(e) => setTz(e.target.value)}>
          {ZONES.map((z) => (
            <option key={z} value={z}>{z}</option>
          ))}
        </select>
        <button onClick={() => void save()} disabled={state === "saving"} className="btn-primary">
          {state === "saving" ? "Saving..." : "Save"}
        </button>
      </div>
      {state === "saved" && <p className="mt-2 text-sm text-emerald-600">Timezone updated.</p>}
      {state === "error" && <p className="mt-2 text-sm text-rose-600">Update failed.</p>}
    </div>
  );
}
