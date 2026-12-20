import type { Metadata } from "next";
import "./globals.css";
import { auth } from "@/lib/auth";
import NavBar from "@/components/nav-bar";

export const metadata: Metadata = {
  title: "MedConfirm — Medication Adherence",
  description:
    "Track scheduled medications, confirm doses via voice or API, and give caregivers read-only adherence visibility.",
};

export default async function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const session = await auth();
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full bg-slate-50 text-slate-900">
        {session?.user ? <NavBar userName={session.user.name ?? session.user.email ?? ""} /> : null}
        <main className={session?.user ? "mx-auto w-full max-w-6xl px-4 py-8" : ""}>{children}</main>
      </body>
    </html>
  );
}
