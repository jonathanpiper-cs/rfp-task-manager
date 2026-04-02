import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { updateMaxTaskDepth, updateOrgRfpEmails } from "@/app/actions/admin";
import type { RfpStatus } from "@/lib/data/types";

const STATUS_OPTIONS: { value: RfpStatus; label: string }[] = [
  { value: "draft", label: "Draft" },
  { value: "in_progress", label: "In progress" },
  { value: "submitted", label: "Submitted" },
  { value: "completed", label: "Completed" },
  { value: "archived", label: "Archived" },
];

export default async function AdminPage() {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  if (ctx.profile.role !== "admin") redirect("/my-tasks");

  const supabase = await createSupabaseServerClient();
  const { data: org } = await supabase.from("org_settings").select("*").eq("id", 1).single();
  const { data: email } = await supabase.from("org_rfp_email_settings").select("*").eq("id", 1).single();

  const triggers = (email?.trigger_statuses ?? []) as RfpStatus[];
  const defaultEmails = (email?.default_emails ?? []) as string[];

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Admin</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Organization task depth, task templates, and default RFP status email routing.
        </p>
        <p className="mt-3">
          <Link
            href="/admin/task-templates"
            className="text-sm font-medium text-[var(--accent)] hover:underline"
          >
            Task templates →
          </Link>
        </p>
      </header>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/30 p-4">
        <h2 className="text-sm font-semibold">Task nesting depth</h2>
        <p className="mt-1 text-xs text-[var(--muted)]">
          Maximum task levels under each RFP (1–5). Not hard-coded in the app binary—read from the database.
        </p>
        <form action={updateMaxTaskDepth} className="mt-4 flex flex-wrap items-end gap-3">
          <div>
            <label htmlFor="max_task_nesting_depth" className="block text-sm font-medium">
              Max depth
            </label>
            <input
              id="max_task_nesting_depth"
              name="max_task_nesting_depth"
              type="number"
              min={1}
              max={5}
              defaultValue={org?.max_task_nesting_depth ?? 3}
              className="mt-1 w-28 min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <button
            type="submit"
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] transition-colors"
          >
            Save
          </button>
        </form>
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/30 p-4">
        <h2 className="text-sm font-semibold">RFP status → email (organization defaults)</h2>
        <p className="mt-1 text-xs text-[var(--muted)]">
          Per-customer overrides are configured on each customer record. Recipients here are merged unless a
          customer opts out of org defaults.
        </p>
        <form action={updateOrgRfpEmails} className="mt-4 space-y-4">
          <div>
            <label htmlFor="default_emails" className="block text-sm font-medium">
              Email addresses (comma-separated)
            </label>
            <textarea
              id="default_emails"
              name="default_emails"
              rows={3}
              defaultValue={defaultEmails.join(", ")}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <fieldset>
            <legend className="text-sm font-medium">Fire when RFP status becomes</legend>
            <ul className="mt-2 grid gap-2 sm:grid-cols-2">
              {STATUS_OPTIONS.map((s) => (
                <li key={s.value} className="flex items-center gap-2">
                  <input
                    type="checkbox"
                    id={`st-${s.value}`}
                    name="trigger_statuses"
                    value={s.value}
                    defaultChecked={triggers.includes(s.value)}
                    className="h-4 w-4"
                  />
                  <label htmlFor={`st-${s.value}`} className="text-sm">
                    {s.label}
                  </label>
                </li>
              ))}
            </ul>
          </fieldset>
          <button
            type="submit"
            className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] transition-colors"
          >
            Save email settings
          </button>
        </form>
      </section>
    </div>
  );
}
