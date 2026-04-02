import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { deleteTaskTemplateForm } from "@/app/actions/task-templates";

export default async function TaskTemplatesListPage() {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  if (ctx.profile.role !== "admin") redirect("/my-tasks");

  const supabase = await createSupabaseServerClient();
  const { data: templates } = await supabase.from("task_templates").select("id, name, description").order("name");

  return (
    <div className="space-y-6">
      <p>
        <Link href="/admin" className="text-sm font-medium text-[var(--accent)] hover:underline">
          ← Admin
        </Link>
      </p>
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Task templates</h1>
          <p className="mt-1 text-sm text-[var(--muted)]">
            Reusable task trees for new RFPs. Managers can apply a template when creating an RFP.
          </p>
        </div>
        <Link
          href="/admin/task-templates/new"
          className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] transition-colors"
        >
          New template
        </Link>
      </header>

      <ul className="space-y-2">
        {(templates ?? []).length === 0 ? (
          <li className="text-sm text-[var(--muted)]">No templates yet.</li>
        ) : (
          (templates ?? []).map((t) => (
            <li
              key={t.id as string}
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border)] bg-[var(--surface)]/30 px-4 py-3"
            >
              <div>
                <Link
                  href={`/admin/task-templates/${t.id}`}
                  className="font-medium text-[var(--accent)] hover:underline"
                >
                  {t.name as string}
                </Link>
                {(t.description as string | null) ? (
                  <p className="mt-0.5 text-xs text-[var(--muted)]">{t.description as string}</p>
                ) : null}
              </div>
              <form action={deleteTaskTemplateForm.bind(null, t.id as string)}>
                <button
                  type="submit"
                  className="rounded text-sm font-medium text-red-500 hover:text-red-400 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-500"
                  aria-label={`Delete ${t.name as string}`}
                >
                  Delete
                </button>
              </form>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
