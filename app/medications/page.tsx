import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import MedicationsManager from "@/components/medications-manager";

export const dynamic = "force-dynamic";

export default async function MedicationsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Medications</h1>
        <p className="mt-1 text-sm text-slate-500">
          Manage your medication schedule: name, spoken aliases, dose, slot, scheduled time, and
          the grace window after which an unconfirmed dose is marked overdue.
        </p>
      </div>
      <MedicationsManager />
    </div>
  );
}
