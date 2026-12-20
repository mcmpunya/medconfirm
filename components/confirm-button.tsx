"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ConfirmButton({
  medicationId,
  taken,
  compact = false,
}: {
  medicationId: string;
  taken: boolean;
  compact?: boolean;
}) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);

  async function confirm() {
    if (taken || loading) return;
    setLoading(true);
    try {
      const res = await fetch("/api/web/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ medicationId }),
      });
      // 200 already-logged and 201 fresh confirm are both success.
      if (!res.ok && res.status !== 200) {
        const data = await res.json().catch(() => null);
        alert(data?.error?.message ?? "Confirmation failed.");
      }
      router.refresh();
    } catch {
      alert("Network error — try again.");
    } finally {
      setLoading(false);
    }
  }

  if (taken) {
    // The state chip on the card already shows "Taken" — no duplicate pill.
    return null;
  }

  return (
    <button
      onClick={() => void confirm()}
      disabled={loading}
      className={
        compact
          ? "rounded-full bg-teal-600 px-3 py-1 text-xs font-semibold text-white transition hover:bg-teal-700 disabled:opacity-50"
          : "btn-primary px-3 py-1.5 text-xs"
      }
    >
      {loading ? "..." : "Confirm taken"}
    </button>
  );
}
