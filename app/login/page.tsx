import { LoginWithGoogle } from "./ui";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const { error } = await searchParams;
  return (
    <main className="mx-auto flex min-h-full max-w-md flex-col justify-center gap-8 px-4 py-12">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--foreground)]">
          RFP Task Manager
        </h1>
        <p className="mt-2 text-sm text-[var(--muted)]">
          Sign in with your Contentstack Google account.
        </p>
      </div>
      <LoginWithGoogle />
      <ErrorNote code={error} />
      <p className="text-center text-xs text-[var(--muted)]">
        Access is limited to <span className="font-medium">@contentstack.com</span> emails.
      </p>
    </main>
  );
}

function ErrorNote({ code }: { code?: string }) {
  if (!code) return null;
  const msg =
    code === "domain"
      ? "Only @contentstack.com Google accounts can use this app."
      : code === "config"
        ? "Server is missing Supabase environment variables."
        : code === "no_profile"
          ? "Signed in, but no profile row yet. Run supabase/migrations/20260324120000_profiles_backfill_and_ensure.sql in the Supabase SQL editor, then refresh. (Accounts created before the auth trigger was added are not backfilled automatically.)"
          : "Sign-in failed. Try again.";
  return (
    <p
      className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-sm text-red-200"
      role="alert"
    >
      {msg}
    </p>
  );
}
