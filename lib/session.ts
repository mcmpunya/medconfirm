import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";

export async function requireSession(): Promise<
  { ok: true; userId: string; email: string | null; name: string | null } | { ok: false }
> {
  const session = await auth();
  const uid = session?.user?.id;
  if (!uid) return { ok: false };
  return { ok: true, userId: uid, email: session.user?.email ?? null, name: session.user?.name ?? null };
}

export function unauthorized(): NextResponse {
  return NextResponse.json(
    { error: { code: "unauthorized", message: "Sign in required." } },
    { status: 401 },
  );
}
