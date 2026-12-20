import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { prisma } from "@/lib/db";
import KeysManager from "@/components/keys-manager";
import TimezoneSelect from "@/components/timezone-select";

export const dynamic = "force-dynamic";

export default async function SettingsKeysPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const user = await prisma.user.findUnique({
    where: { id: session.user.id },
    select: { timezone: true },
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Settings · Devices &amp; API keys</h1>
        <p className="mt-1 text-sm text-slate-500">
          Device-bound API keys let a Xiaozhi MCP bridge (or any client) confirm doses on your
          behalf. Keys are SHA-256 hashed at rest, scoped, and bound to a single device identity.
        </p>
      </div>
      <TimezoneSelect current={user?.timezone ?? "Asia/Kuala_Lumpur"} />
      <KeysManager />
    </div>
  );
}
