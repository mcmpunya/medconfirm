"use client";

import { useCallback, useEffect, useState } from "react";

interface ApiKey {
  id: string;
  keyPrefix: string;
  deviceId: string;
  deviceName: string;
  scopes: string[];
  revokedAt: string | null;
  lastUsedAt: string | null;
  createdAt: string;
  status: string;
}

const ALL_SCOPES = [
  { value: "med:read", desc: "List medications, daily status, history" },
  { value: "med:confirm", desc: "Confirm doses (POST /medications/confirm)" },
  { value: "med:manage", desc: "Create / update medication schedules" },
];

function CopyButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setCopied(true);
          setTimeout(() => setCopied(false), 1600);
        } catch {
          setCopied(false);
        }
      }}
      className="rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-semibold text-slate-600 transition hover:bg-slate-50"
    >
      {copied ? "Copied" : "Copy"}
    </button>
  );
}

function fmt(dt: string | null): string {
  if (!dt) return "never";
  return new Date(dt).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short" });
}

export default function KeysManager() {
  const [keys, setKeys] = useState<ApiKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [deviceId, setDeviceId] = useState("");
  const [deviceName, setDeviceName] = useState("");
  const [scopes, setScopes] = useState<string[]>(["med:read", "med:confirm"]);
  const [error, setError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const [freshKey, setFreshKey] = useState<{ raw: string; deviceId: string; deviceName: string } | null>(null);

  const load = useCallback(async () => {
    const res = await fetch("/api/web/keys");
    if (res.ok) {
      const data = await res.json();
      setKeys(data.apiKeys);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    // Fetch-on-mount: setState lands asynchronously after the fetch resolves.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  function toggleScope(s: string) {
    setScopes((cur) => (cur.includes(s) ? cur.filter((x) => x !== s) : [...cur, s]));
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setCreating(true);
    const res = await fetch("/api/web/keys", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deviceId, deviceName, scopes }),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
      setError(data?.error?.message ?? "Failed to create API key.");
    } else {
      setFreshKey({ raw: data.rawKey, deviceId: data.apiKey.deviceId, deviceName: data.apiKey.deviceName });
      setDeviceId("");
      setDeviceName("");
      await load();
    }
    setCreating(false);
  }

  async function revoke(k: ApiKey) {
    if (!window.confirm(`Revoke the key for "${k.deviceName}" (${k.deviceId})? The device will immediately lose API access.`)) return;
    await fetch(`/api/web/keys/${k.id}/revoke`, { method: "POST" });
    await load();
  }

  const snippet = (keyVal: string, devId: string) =>
    [
      "# Railway / deployment environment variables",
      `MED_API_BASE_URL=https://your-app.example.com`,
      `MED_API_KEY=${keyVal}`,
      `MED_DEVICE_ID=${devId}`,
      "",
      "# Test with curl",
      `curl $MED_API_BASE_URL/api/v1/me \\`,
      `  -H "Authorization: Bearer $MED_API_KEY" \\`,
      `  -H "X-Device-Id: $MED_DEVICE_ID"`,
    ].join("\n");

  return (
    <div className="space-y-6">
      {freshKey && (
        <div className="card border-teal-300 p-5">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-teal-800">
              API key created for {freshKey.deviceName} — shown once, never again
            </h3>
            <CopyButton text={freshKey.raw} />
          </div>
          <pre className="mt-3 overflow-x-auto rounded-lg bg-slate-900 p-3 text-xs leading-5 text-teal-200">
            {freshKey.raw}
          </pre>
          <div className="mt-4">
            <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Setup snippet (copy to your Xiaozhi bridge / Railway variables)
            </p>
            <pre className="overflow-x-auto rounded-lg bg-slate-50 p-3 text-xs leading-5 text-slate-700">
              {snippet(freshKey.raw, freshKey.deviceId)}
            </pre>
            <div className="mt-2 flex justify-end">
              <CopyButton text={snippet(freshKey.raw, freshKey.deviceId)} />
            </div>
          </div>
          <p className="mt-3 text-xs text-slate-400">
            Store it now in your device&apos;s environment — only its SHA-256 hash is kept on the server.
          </p>
        </div>
      )}

      <form onSubmit={create} className="card p-5">
        <h2 className="mb-1 text-base font-semibold text-slate-900">Create device-bound API key</h2>
        <p className="mb-4 text-sm text-slate-500">
          Each key is bound to one device identity (e.g. your Xiaozhi bridge) and scoped to
          explicit permissions. Requests with a mismatched <code>X-Device-Id</code> header are rejected.
        </p>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label className="label" htmlFor="key-device-id">Device ID *</label>
            <input
              id="key-device-id"
              className="input font-mono"
              value={deviceId}
              onChange={(e) => setDeviceId(e.target.value)}
              placeholder="xiaozhi-living-room"
              pattern="[a-zA-Z0-9][a-zA-Z0-9._-]{1,63}"
              required
            />
            <p className="mt-1 text-xs text-slate-400">Unique machine identifier; validated against X-Device-Id.</p>
          </div>
          <div>
            <label className="label" htmlFor="key-device-name">Device name *</label>
            <input
              id="key-device-name"
              className="input"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="Xiaozhi speaker — living room"
              required
            />
            <p className="mt-1 text-xs text-slate-400">Human-readable label shown in the adherence log.</p>
          </div>
        </div>

        <div className="mt-4">
          <span className="label">Scopes *</span>
          <div className="space-y-2">
            {ALL_SCOPES.map((s) => (
              <label key={s.value} className="flex cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 hover:bg-slate-50">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-teal-600"
                  checked={scopes.includes(s.value)}
                  onChange={() => toggleScope(s.value)}
                />
                <span>
                  <span className="block font-mono text-xs font-semibold text-slate-800">{s.value}</span>
                  <span className="block text-xs text-slate-500">{s.desc}</span>
                </span>
              </label>
            ))}
          </div>
        </div>

        {error && <p className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p>}

        <button type="submit" disabled={creating || scopes.length === 0} className="btn-primary mt-4">
          {creating ? "Creating..." : "Generate API key"}
        </button>
      </form>

      <section className="card p-5">
        <h2 className="mb-4 text-base font-semibold text-slate-900">Existing keys ({keys.length})</h2>
        {loading ? (
          <p className="text-sm text-slate-500">Loading...</p>
        ) : keys.length === 0 ? (
          <p className="text-sm text-slate-500">No API keys yet. Create one above to connect a device.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200">
                  <th className="th">Key</th>
                  <th className="th">Device</th>
                  <th className="th">Scopes</th>
                  <th className="th">Last used</th>
                  <th className="th">Created</th>
                  <th className="th text-right">Status</th>
                </tr>
              </thead>
              <tbody>
                {keys.map((k) => (
                  <tr key={k.id} className="border-b border-slate-100 last:border-0">
                    <td className="td font-mono text-xs">{k.keyPrefix}…</td>
                    <td className="td">
                      <span className="font-semibold text-slate-900">{k.deviceName}</span>
                      <div className="font-mono text-xs text-slate-400">{k.deviceId}</div>
                    </td>
                    <td className="td">
                      <div className="flex flex-wrap gap-1">
                        {k.scopes.map((s) => (
                          <span key={s} className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">
                            {s}
                          </span>
                        ))}
                      </div>
                    </td>
                    <td className="td text-xs">{fmt(k.lastUsedAt)}</td>
                    <td className="td text-xs">{fmt(k.createdAt)}</td>
                    <td className="td text-right">
                      {k.status === "active" ? (
                        <button onClick={() => void revoke(k)} className="btn-danger">
                          Revoke
                        </button>
                      ) : (
                        <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-500">
                          Revoked
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
