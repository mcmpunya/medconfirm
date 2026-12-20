import { redirect } from "next/navigation";
import { auth, enabledProviders } from "@/lib/auth";
import { DemoLoginForm, OAuthButton } from "@/components/login-forms";

const GoogleIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
    <path fill="#4285F4" d="M23.5 12.3c0-.9-.1-1.5-.2-2.2H12v4.2h6.6c-.1 1.1-.8 2.8-2.4 3.9l-.1.1 3.6 2.8.2.2c2.3-2.1 3.6-5.2 3.6-9z" />
    <path fill="#34A853" d="M12 24c3.2 0 5.9-1.1 7.8-2.9l-3.7-2.9c-1 .7-2.4 1.2-4.1 1.2-3.2 0-5.9-2.1-6.8-5l-.1.1-3.8 2.9-.1.2C3.2 21.3 7.3 24 12 24z" />
    <path fill="#FBBC05" d="M5.2 14.4c-.3-.8-.4-1.6-.4-2.4s.1-1.6.4-2.4V9.4L1.3 6.5l-.1.2C.5 8.2 0 10 0 12s.5 3.8 1.2 5.3l4-2.9z" />
    <path fill="#EA4335" d="M12 4.7c2.2 0 3.7.9 4.5 1.7l3.3-3.2C17.9 1.2 15.2 0 12 0 7.3 0 3.2 2.7 1.2 6.5l4 3.1c.9-2.8 3.6-4.9 6.8-4.9z" />
  </svg>
);

const GitHubIcon = (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="#24292f" aria-hidden="true">
    <path d="M12 .5A11.5 11.5 0 0 0 .5 12a11.5 11.5 0 0 0 7.9 10.9c.6.1.8-.2.8-.5v-2c-3.2.7-3.9-1.5-3.9-1.5-.5-1.3-1.3-1.7-1.3-1.7-1-.7.1-.7.1-.7 1.2.1 1.8 1.2 1.8 1.2 1 1.8 2.6 1.3 3.3 1 .1-.8.4-1.3.7-1.6-2.6-.3-5.3-1.3-5.3-5.7 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.3 1.2a11.4 11.4 0 0 1 6 0c2.3-1.5 3.3-1.2 3.3-1.2.6 1.6.2 2.8.1 3.1.7.8 1.2 1.8 1.2 3.1 0 4.4-2.7 5.4-5.3 5.7.4.4.8 1.1.8 2.2v3.3c0 .3.2.6.8.5A11.5 11.5 0 0 0 23.5 12 11.5 11.5 0 0 0 12 .5z" />
  </svg>
);

export default async function LoginPage() {
  const session = await auth();
  if (session?.user) redirect("/");

  const google = enabledProviders.google();
  const github = enabledProviders.github();
  const demo = enabledProviders.demo();
  const oauthConfigured = google || github;

  return (
    <div className="flex min-h-screen items-center justify-center bg-gradient-to-b from-slate-50 to-slate-100 px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-8 text-center">
          <div className="mb-4 inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-teal-600 text-2xl font-bold text-white">
            M
          </div>
          <h1 className="text-3xl font-bold tracking-tight text-slate-900">MedConfirm</h1>
          <p className="mt-2 text-sm text-slate-500">
            Medication adherence and confirmation — scheduled doses, voice/API confirmations,
            caregiver visibility.
          </p>
        </div>

        <div className="card p-6 sm:p-8">
          <div className="space-y-3">
            <OAuthButton provider="google" label="Continue with Google" disabled={!google} icon={GoogleIcon} />
            <OAuthButton provider="github" label="Continue with GitHub" disabled={!github} icon={GitHubIcon} />
          </div>

          {!oauthConfigured && (
            <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs leading-5 text-amber-700">
              Google / GitHub sign-in activates automatically once <code>AUTH_GOOGLE_ID / AUTH_GOOGLE_SECRET</code> or{" "}
              <code>AUTH_GITHUB_ID / AUTH_GITHUB_SECRET</code> are set in the environment. Until then, use the email
              sign-in below (demo mode).
            </p>
          )}

          <div className="my-6 flex items-center gap-3">
            <span className="h-px flex-1 bg-slate-200" />
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">
              {oauthConfigured ? "or email" : "demo sign-in"}
            </span>
            <span className="h-px flex-1 bg-slate-200" />
          </div>

          {demo ? (
            <DemoLoginForm />
          ) : (
            <p className="text-sm text-slate-400">
              Email sign-in is disabled (ENABLE_DEMO_LOGIN=false).
            </p>
          )}
        </div>

        <p className="mt-6 text-center text-xs leading-5 text-slate-400">
          Scope: adherence logging and schedule reminders only. MedConfirm does not provide
          medical diagnosis, dosing adjustments, or double-up guidance.
        </p>
      </div>
    </div>
  );
}
