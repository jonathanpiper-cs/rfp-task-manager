import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { updateMySettings } from "@/app/actions/settings";
import { claimFirstAdmin } from "@/app/actions/admin";

export default async function SettingsPage() {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");

  const prefs = (ctx.profile.notification_prefs ?? {}) as { reminders_enabled?: boolean };

  const supabase = await createSupabaseServerClient();
  const { data: adminRow } = await supabase.from("profiles").select("id").eq("role", "admin").limit(1);
  const organizationHasAdmin = (adminRow?.length ?? 0) > 0;
  const canClaimFirstAdmin = !organizationHasAdmin && ctx.profile.role !== "admin";

  return (
    <div className="mx-auto max-w-lg space-y-6">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Settings</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Slack member ID and reminder preferences (defaults on; you can opt out).
        </p>
      </header>

      {canClaimFirstAdmin ? (
        <section
          className="rounded-2xl border border-amber-500/40 bg-amber-500/10 p-4"
          aria-labelledby="first-admin-heading"
        >
          <h2 id="first-admin-heading" className="text-sm font-semibold text-[var(--foreground)]">
            No administrator yet
          </h2>
          <p className="mt-2 text-sm text-[var(--muted)]">
            This organization has no <strong>admin</strong> user. If you are responsible for RFP tooling, you can
            claim the first admin seat once. After that, only admins can change roles (via SQL for now).
          </p>
          <form action={claimFirstAdmin} className="mt-4">
            <button
              type="submit"
              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-500 dark:bg-amber-500"
            >
              Become organization admin
            </button>
          </form>
        </section>
      ) : null}

      <form action={updateMySettings} className="space-y-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)]/30 p-4">
        <div>
          <label htmlFor="slack_user_id" className="block text-sm font-medium">
            Slack member ID (for DMs)
          </label>
          <input
            id="slack_user_id"
            name="slack_user_id"
            defaultValue={ctx.profile.slack_user_id ?? ""}
            placeholder="U01234567"
            className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
          />
          <p className="mt-1 text-xs text-[var(--muted)]">
            Find this in Slack under Profile → More → Copy member ID.
          </p>
        </div>
        <div>
          <label htmlFor="timezone" className="block text-sm font-medium">
            Timezone
          </label>
          <input
            id="timezone"
            name="timezone"
            defaultValue={ctx.profile.timezone}
            className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
          />
        </div>
        <div className="flex items-center gap-2">
          <input
            id="reminders_enabled"
            name="reminders_enabled"
            type="checkbox"
            defaultChecked={prefs.reminders_enabled !== false}
            className="h-4 w-4"
          />
          <label htmlFor="reminders_enabled" className="text-sm">
            Enable due-date reminders (Slack) when the reminder job is configured
          </label>
        </div>
        <button
          type="submit"
          className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
        >
          Save
        </button>
      </form>
    </div>
  );
}
