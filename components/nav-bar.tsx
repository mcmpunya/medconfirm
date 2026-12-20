import Link from "next/link";
import SignOutButton from "@/components/sign-out-button";

const links = [
  { href: "/", label: "Today" },
  { href: "/medications", label: "Medications" },
  { href: "/caregiver", label: "Caregiver" },
  { href: "/settings/keys", label: "Settings" },
];

export default function NavBar({ userName }: { userName: string }) {
  return (
    <header className="border-b border-slate-200 bg-white">
      <nav className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3">
        <div className="flex items-center gap-6">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 font-bold text-white">
              M
            </span>
            <span className="text-lg font-bold tracking-tight text-slate-900">MedConfirm</span>
          </Link>
          <ul className="hidden items-center gap-1 sm:flex">
            {links.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  className="rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-slate-900"
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex items-center gap-3">
          <span className="hidden max-w-40 truncate text-sm text-slate-500 md:block" title={userName}>
            {userName}
          </span>
          <SignOutButton />
        </div>
      </nav>
    </header>
  );
}
