import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { getSessionContext, isPrivileged } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { updateRfp } from "@/app/actions/rfps";
import { createTask, submitRemoveAssigneeForm } from "@/app/actions/tasks";
import { taskDepth } from "@/lib/tasks/tree";
import type { TaskRow, TaskStatus } from "@/lib/data/types";
import { TaskStatusForm } from "@/components/TaskStatusForm";
import { TaskAssigneePicker } from "@/components/TaskAssigneePicker";
import { assigneeChipClass, assigneeChipRemoveClass } from "@/lib/ui/assigneeChip";

export default async function RfpDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  if (!isPrivileged(ctx.profile.role)) redirect("/my-tasks");
  const { id: rfpId } = await params;

  const supabase = await createSupabaseServerClient();
  const { data: rfp, error } = await supabase
    .from("rfps")
    .select("*, customers ( id, name )")
    .eq("id", rfpId)
    .single();
  if (error || !rfp) notFound();

  const customerId = rfp.customer_id as string;
  const customerName = (rfp.customers as { name: string } | null)?.name ?? "Customer";

  const { data: org } = await supabase.from("org_settings").select("max_task_nesting_depth").eq("id", 1).single();
  const maxDepth = (org?.max_task_nesting_depth as number) ?? 3;

  const { data: taskRows } = await supabase.from("tasks").select("*").eq("rfp_id", rfpId).order("deadline");
  const tasks = (taskRows ?? []) as TaskRow[];
  const byId = new Map(tasks.map((t) => [t.id, t]));

  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .order("full_name", { ascending: true });

  const profileLabel = new Map<string, string>();
  for (const p of profiles ?? []) {
    const name = (p.full_name as string | null)?.trim();
    profileLabel.set(p.id as string, name || (p.email as string));
  }

  const taskIds = tasks.map((t) => t.id);
  const assignMap = new Map<string, { id: string; label: string }[]>();
  if (taskIds.length > 0) {
    const { data: assigns, error: assignsError } = await supabase
      .from("task_assignees")
      .select("task_id, user_id")
      .in("task_id", taskIds);
    if (assignsError) {
      throw new Error(assignsError.message);
    }
    for (const a of assigns ?? []) {
      const uid = a.user_id as string;
      const label = profileLabel.get(uid) ?? uid;
      const list = assignMap.get(a.task_id as string) ?? [];
      list.push({ id: uid, label });
      assignMap.set(a.task_id as string, list);
    }
  }

  const sortedTasks = [...tasks].sort((a, b) => {
    const da = taskDepth(a.id, byId);
    const db = taskDepth(b.id, byId);
    if (da !== db) return da - db;
    return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
  });

  const parentOptions = tasks.map((t) => ({
    id: t.id,
    label: `${"—".repeat(taskDepth(t.id, byId) - 1)} ${t.title}`.trim(),
  }));

  const deadlineLocal = toDatetimeLocalValue(rfp.deadline as string);

  return (
    <div className="space-y-8">
      <p className="text-sm">
        <Link href={`/customers/${customerId}`} className="font-medium text-sky-600 dark:text-sky-400">
          ← {customerName}
        </Link>
      </p>

      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{rfp.title as string}</h1>
        <p className="text-sm text-[var(--muted)]">
          Max task nesting for the org: <strong>{maxDepth}</strong> levels under this RFP.
        </p>
      </header>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/30 p-4">
        <h2 className="text-sm font-semibold">RFP details</h2>
        <form action={updateRfp.bind(null, rfpId)} className="mt-4 grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="customer_id" value={customerId} />
          <div className="sm:col-span-2">
            <label htmlFor="title" className="block text-sm font-medium">
              Title
            </label>
            <input
              id="title"
              name="title"
              required
              defaultValue={rfp.title as string}
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="deadline" className="block text-sm font-medium">
              Deadline
            </label>
            <input
              id="deadline"
              name="deadline"
              type="datetime-local"
              required
              defaultValue={deadlineLocal}
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="status" className="block text-sm font-medium">
              Status
            </label>
            <select
              id="status"
              name="status"
              defaultValue={rfp.status as string}
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            >
              <option value="draft">Draft</option>
              <option value="in_progress">In progress</option>
              <option value="submitted">Submitted</option>
              <option value="completed">Completed</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="arphie_url" className="block text-sm font-medium">
              Arphie URL
            </label>
            <input
              id="arphie_url"
              name="arphie_url"
              defaultValue={(rfp.arphie_url as string | null) ?? ""}
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="arphie_external_id" className="block text-sm font-medium">
              Arphie external ID
            </label>
            <input
              id="arphie_external_id"
              name="arphie_external_id"
              defaultValue={(rfp.arphie_external_id as string | null) ?? ""}
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="notes" className="block text-sm font-medium">
              Notes
            </label>
            <textarea
              id="notes"
              name="notes"
              rows={3}
              defaultValue={(rfp.notes as string | null) ?? ""}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white dark:bg-sky-500"
            >
              Save RFP
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/30 p-4">
        <h2 className="text-sm font-semibold">New task</h2>
        <form action={createTask} className="mt-4 grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="rfp_id" value={rfpId} />
          <div className="sm:col-span-2">
            <label htmlFor="parent_task_id" className="block text-sm font-medium">
              Parent task (optional)
            </label>
            <select
              id="parent_task_id"
              name="parent_task_id"
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            >
              <option value="">— Top level —</option>
              {parentOptions.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="task_title" className="block text-sm font-medium">
              Title
            </label>
            <input
              id="task_title"
              name="title"
              required
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="task_deadline" className="block text-sm font-medium">
              Deadline (must be on/before RFP deadline)
            </label>
            <input
              id="task_deadline"
              name="deadline"
              type="datetime-local"
              required
              defaultValue={deadlineLocal}
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="task_notes" className="block text-sm font-medium">
              Notes
            </label>
            <textarea
              id="task_notes"
              name="notes"
              rows={2}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white dark:bg-sky-500"
            >
              Add task
            </button>
          </div>
        </form>
      </section>

      <section>
        <h2 className="text-sm font-semibold text-[var(--muted)]">Tasks</h2>
        <ul className="mt-3 space-y-4">
          {sortedTasks.map((t) => {
            const depth = taskDepth(t.id, byId);
            const pad = (depth - 1) * 14;
            const assignees = assignMap.get(t.id) ?? [];
            return (
              <li
                key={t.id}
                className="rounded-2xl border border-[var(--border)] bg-[var(--background)] p-4"
                style={{ marginLeft: pad }}
              >
                <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                  <div className="min-w-0 space-y-2">
                    <p className="font-semibold">{t.title}</p>
                    <p className="text-sm text-[var(--muted)]">
                      Due{" "}
                      {new Date(t.deadline).toLocaleString(undefined, {
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </p>
                    <div className="text-sm">
                      <p className="font-medium text-[var(--muted)]">Assignees</p>
                      {assignees.length === 0 ? (
                        <p className="mt-2 text-[var(--muted)]">None</p>
                      ) : (
                        <ul className="mt-2 flex flex-wrap gap-2">
                          {assignees.map((a) => (
                            <li key={a.id}>
                              <form action={submitRemoveAssigneeForm} className="inline">
                                <input type="hidden" name="task_id" value={t.id} />
                                <input type="hidden" name="user_id" value={a.id} />
                                <span className={assigneeChipClass}>
                                  <span>{a.label}</span>
                                  <button
                                    type="submit"
                                    className={assigneeChipRemoveClass}
                                    aria-label={`Remove ${a.label}`}
                                  >
                                    ×
                                  </button>
                                </span>
                              </form>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                    <div className="mt-4">
                      <TaskAssigneePicker
                        key={`picker-${t.id}-${assignees.map((a) => a.id).sort().join("-")}`}
                        taskId={t.id}
                        savedAssigneeIds={assignees.map((a) => a.id)}
                        profiles={(profiles ?? []).map((p) => ({
                          id: p.id as string,
                          fullName: p.full_name as string | null,
                          email: p.email as string,
                        }))}
                      />
                    </div>
                  </div>
                  <TaskStatusForm taskId={t.id} current={t.status as TaskStatus} />
                </div>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}

function toDatetimeLocalValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
