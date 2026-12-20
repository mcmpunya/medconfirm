"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";

interface Medication {
  id: string;
  name: string;
  aliases: string[];
  dose: string | null;
  slot: string;
  scheduledTime: string | null;
  graceMinutes: number;
  active: boolean;
  notesReminderId: string | null;
}

const SLOTS = ["morning", "afternoon", "evening", "bedtime"] as const;

const emptyForm = {
  name: "",
  aliases: "",
  dose: "",
  slot: "morning",
  scheduledTime: "",
  graceMinutes: "30",
  notesReminderId: "",
};

export default function MedicationsManager() {
  const router = useRouter();
  const [meds, setMeds] = useState<Medication[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [form, setForm] = useState({ ...emptyForm });
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch("/api/web/medications");
    if (res.ok) {
      const data = await res.json();
      setMeds(data.medications);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    // Fetch-on-mount: setState lands asynchronously after the fetch resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  function startCreate() {
    setEditingId(null);
    setForm({ ...emptyForm });
    setError(null);
    setNotice(null);
  }

  function startEdit(m: Medication) {
    setEditingId(m.id);
    setForm({
      name: m.name,
      aliases: m.aliases.join(", "),
      dose: m.dose ?? "",
      slot: m.slot,
      scheduledTime: m.scheduledTime ?? "",
      graceMinutes: String(m.graceMinutes),
      notesReminderId: m.notesReminderId ?? "",
    });
    setError(null);
    setNotice(null);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setNotice(null);
    const payload: Record<string, unknown> = {
      name: form.name,
      slot: form.slot,
      aliases: form.aliases,
      graceMinutes: Number(form.graceMinutes),
      ...(form.dose !== "" ? { dose: form.dose } : { dose: null }),
      ...(form.scheduledTime !== "" ? { scheduledTime: form.scheduledTime } : { scheduledTime: null }),
      ...(form.notesReminderId !== "" ? { notesReminderId: form.notesReminderId } : { notesReminderId: null }),
    };
    const res = await fetch(
      editingId ? `/api/web/medications/${editingId}` : "/api/web/medications",
      {
        method: editingId ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      },
    );
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setError(data?.error?.message ?? "Save failed.");
    } else {
      setNotice(editingId ? "Medication updated." : "Medication added.");
      startCreate();
      await load();
      router.refresh();
    }
    setSaving(false);
  }

  async function toggleActive(m: Medication) {
    const res = await fetch(`/api/web/medications/${m.id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ active: !m.active }),
    });
    if (res.ok) {
      await load();
      router.refresh();
    }
  }

  async function remove(m: Medication) {
    if (!window.confirm(`Delete "${m.name}"? This cannot be undone.`)) return;
    const res = await fetch(`/api/web/medications/${m.id}`, { method: "DELETE" });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      alert(data?.error?.message ?? "Delete failed.");
    } else {
      await load();
      router.refresh();
    }
  }

  if (loading) return <p className="text-sm text-slate-500">Loading medications...</p>;

  const active = meds.filter((m) => m.active);
  const inactive = meds.filter((m) => !m.active);

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_380px]">
      <div className="space-y-6">
        <section className="card p-5">
          <h2 className="mb-4 text-base font-semibold text-slate-900">
            Medications ({active.length} active)
          </h2>
          {active.length === 0 && (
            <p className="text-sm text-slate-500">
              No active medications. Use the form to add your first schedule entry.
            </p>
          )}
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="th">Medication</th>
                <th className="th">Slot</th>
                <th className="th">Time</th>
                <th className="th">Grace</th>
                <th className="th text-right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {active.map((m) => (
                <tr key={m.id} className="border-b border-slate-100 last:border-0">
                  <td className="td">
                    <span className="font-semibold text-slate-900">{m.name}</span>
                    {m.dose && <span className="ml-2 text-xs text-slate-500">{m.dose}</span>}
                    {m.aliases.length > 0 && (
                      <div className="text-xs text-slate-400">spoken as: {m.aliases.join(", ")}</div>
                    )}
                  </td>
                  <td className="td capitalize">{m.slot}</td>
                  <td className="td whitespace-nowrap">{m.scheduledTime ?? "—"}</td>
                  <td className="td whitespace-nowrap">{m.graceMinutes} min</td>
                  <td className="td text-right">
                    <div className="flex justify-end gap-2">
                      <button onClick={() => startEdit(m)} className="btn-ghost px-3 py-1.5 text-xs">
                        Edit
                      </button>
                      <button onClick={() => void toggleActive(m)} className="btn-ghost px-3 py-1.5 text-xs">
                        Archive
                      </button>
                      <button onClick={() => void remove(m)} className="btn-danger">
                        Delete
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {inactive.length > 0 && (
          <section className="card p-5">
            <h2 className="mb-4 text-base font-semibold text-slate-900">Archived</h2>
            <ul className="space-y-2">
              {inactive.map((m) => (
                <li key={m.id} className="flex items-center justify-between rounded-lg bg-slate-50 px-3 py-2">
                  <span className="text-sm text-slate-600">
                    {m.name} <span className="text-xs text-slate-400">({m.slot})</span>
                  </span>
                  <div className="flex gap-2">
                    <button onClick={() => startEdit(m)} className="btn-ghost px-3 py-1.5 text-xs">
                      Edit
                    </button>
                    <button onClick={() => void toggleActive(m)} className="btn-ghost px-3 py-1.5 text-xs">
                      Restore
                    </button>
                    <button onClick={() => void remove(m)} className="btn-danger">
                      Delete
                    </button>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-3 text-xs text-slate-400">
              Archived medications keep their history in the adherence ledger but are no longer
              tracked or listed for daily confirmation.
            </p>
          </section>
        )}
      </div>

      <form onSubmit={save} className="card h-fit p-5 lg:sticky lg:top-6">
        <h2 className="mb-4 text-base font-semibold text-slate-900">
          {editingId ? "Edit medication" : "Add medication"}
        </h2>

        <div className="space-y-4">
          <div>
            <label className="label" htmlFor="med-name">Name *</label>
            <input id="med-name" className="input" value={form.name} required maxLength={200}
              placeholder="e.g. Metformin" onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </div>

          <div>
            <label className="label" htmlFor="med-aliases">Spoken aliases (comma-separated)</label>
            <input id="med-aliases" className="input" value={form.aliases}
              placeholder="e.g. metformin, met for, sugar pill" onChange={(e) => setForm({ ...form, aliases: e.target.value })} />
            <p className="mt-1 text-xs text-slate-400">
              Names a voice assistant may use when confirming this dose.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="med-dose">Dose</label>
              <input id="med-dose" className="input" value={form.dose} maxLength={100}
                placeholder="e.g. 500 mg" onChange={(e) => setForm({ ...form, dose: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="med-slot">Slot *</label>
              <select id="med-slot" className="input" value={form.slot} onChange={(e) => setForm({ ...form, slot: e.target.value })}>
                {SLOTS.map((s) => (
                  <option key={s} value={s} className="capitalize">{s}</option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="label" htmlFor="med-time">Scheduled time</label>
              <input id="med-time" type="time" className="input" value={form.scheduledTime}
                onChange={(e) => setForm({ ...form, scheduledTime: e.target.value })} />
            </div>
            <div>
              <label className="label" htmlFor="med-grace">Grace window (min)</label>
              <input id="med-grace" type="number" min={0} max={1440} className="input" value={form.graceMinutes}
                onChange={(e) => setForm({ ...form, graceMinutes: e.target.value })} />
            </div>
          </div>

          <div>
            <label className="label" htmlFor="med-notes">Notes reminder ID (optional)</label>
            <input id="med-notes" className="input" value={form.notesReminderId}
              placeholder="external reminder UUID" onChange={(e) => setForm({ ...form, notesReminderId: e.target.value })} />
            <p className="mt-1 text-xs text-slate-400">
              Documented link to an external notes-service reminder. Confirmations never auto-clear
              external reminders — they are left to the notes service by default.
            </p>
          </div>
        </div>

        {error && (
          <p className="mt-4 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>
        )}
        {notice && (
          <p className="mt-4 rounded-lg bg-emerald-50 px-3 py-2 text-sm text-emerald-700">{notice}</p>
        )}

        <div className="mt-5 flex gap-2">
          <button type="submit" disabled={saving} className="btn-primary flex-1">
            {saving ? "Saving..." : editingId ? "Save changes" : "Add medication"}
          </button>
          {editingId && (
            <button type="button" onClick={startCreate} className="btn-ghost">
              Cancel
            </button>
          )}
        </div>
      </form>
    </div>
  );
}
