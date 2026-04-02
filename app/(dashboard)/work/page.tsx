import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionContext, isPrivileged } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { TaskStatusForm } from "@/components/TaskStatusForm";
import { taskDepth } from "@/lib/tasks/tree";
import { embedOne } from "@/lib/supabase/embed";
import type { TaskRow, TaskStatus } from "@/lib/data/types";

type TaskWithRfp = TaskRow & {
  rfps: {
    id: string;
    title: string;
    deadline: string;
    customers: { id: string; name: string } | null;
  } | null;
};

export default async function WorkPage({
  searchParams,
}: {
  searchParams: Promise<{
    hideCompleted?: string;
    group?: string;
    sort?: string;
  }>;
}) {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  if (!isPrivileged(ctx.profile.role)) redirect("/my-tasks");

  const sp = await searchParams;
  const hideCompleted = sp.hideCompleted !== "0";
  const group = sp.group === "account" ? "account" : sp.group === "assignee" ? "assignee" : "none";
  const sort = sp.sort === "status" ? "status" : "deadline";

  const supabase = await createSupabaseServerClient();
  const { data: tasks, error } = await supabase
    .from("tasks")
    .select(
      `
      id,
      rfp_id,
      parent_task_id,
      title,
      deadline,
      status,
      notes,
      rfps (
        id,
        title,
        deadline,
        customers ( id, name )
      )
    `,
    )
    .order("deadline", { ascending: true });

  if (error) {
    return <p className="text-sm text-red-400">{error.message}</p>;
  }

  let rows = (tasks ?? []) as unknown as TaskWithRfp[];
  if (hideCompleted) {
    rows = rows.filter((t) => t.status !== "completed");
  }

  const rfpIds = Array.from(new Set(rows.map((t) => t.rfp_id)));
  let depthMap = new Map<string, TaskRow>();
  if (rfpIds.length > 0) {
    const { data: allForDepth } = await supabase.from("tasks").select("*").in("rfp_id", rfpIds);
    depthMap = new Map((allForDepth as TaskRow[] | null)?.map((t) => [t.id, t]) ?? []);
  }

  const taskIds = rows.map((t) => t.id);
  const assigneesByTask = new Map<string, { label: string; id: string }[]>();
  if (taskIds.length > 0) {
    const { data: assigns } = await supabase
      .from("task_assignees")
      .select("task_id, user_id, profiles ( full_name, email )")
      .in("task_id", taskIds);
    for (const a of assigns ?? []) {
      const prof = embedOne<{ full_name: string | null; email: string | null }>(a.profiles);
      const label = prof?.full_name ?? prof?.email ?? (a.user_id as string);
      const list = assigneesByTask.get(a.task_id as string) ?? [];
      list.push({ label, id: a.user_id as string });
      assigneesByTask.set(a.task_id as string, list);
    }
  }

  rows.sort((a, b) => {
    if (sort === "status") return a.status.localeCompare(b.status);
    return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
  });

  const grouped =
    group === "account"
      ? groupBy(rows, (t) => t.rfps?.customers?.name ?? "—")
      : group === "assignee"
        ? groupBy(rows, (t) => {
            const names = assigneesByTask.get(t.id)?.map((x) => x.label) ?? [];
            return names.length ? names.join(", ") : "Unassigned";
          })
        : new Map([["All tasks", rows]]);

  const { data: allRfps } = await supabase
    .from("rfps")
    .select("id, title, customers ( name )")
    .order("deadline", { ascending: true });
  const rfpList = allRfps ?? [];

  const { data: allTasksCount } = await supabase.from("tasks").select("id, rfp_id, status");
  const summaryByRfp = new Map<string, { total: number; done: number }>();
  for (const t of allTasksCount ?? []) {
    const rid = t.rfp_id as string;
    const cur = summaryByRfp.get(rid) ?? { total: 0, done: 0 };
    cur.total += 1;
    if (t.status === "completed") cur.done += 1;
    summaryByRfp.set(rid, cur);
  }

  return (
    <div className="space-y-8">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">All work</h1>
        <p className="text-sm text-[var(--muted)]">
          Sort by deadline or status, group by account or assignee, optionally hide completed tasks.
        </p>
      </header>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/30 p-4">
        <h2 className="text-sm font-semibold text-[var(--foreground)]">RFP overview</h2>
        <p className="mt-1 text-xs text-[var(--muted)]">
          Completion uses all tasks under each RFP (including subtasks).
        </p>
        <ul className="mt-3 space-y-2 text-sm">
          {rfpList.map((r) => {
            const id = r.id as string;
            const title = r.title as string;
            const customer = embedOne<{ name: string }>(r.customers)?.name ?? "—";
            const s = summaryByRfp.get(id) ?? { total: 0, done: 0 };
            const pct = s.total === 0 ? 0 : Math.round((s.done / s.total) * 100);
            return (
              <li
                key={id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-[var(--border)] px-3 py-2"
              >
                <div>
                  <span className="font-medium">{customer}</span> — {title}
                </div>
                <div className="text-xs text-[var(--muted)]">
                  {s.done}/{s.total} tasks completed ({pct}%)
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <form className="flex flex-wrap gap-4 text-sm" method="get">
        <div className="flex flex-col gap-1">
          <label htmlFor="hc">Completed tasks</label>
          <select
            id="hc"
            name="hideCompleted"
            defaultValue={hideCompleted ? "1" : "0"}
            className="min-h-11 rounded-lg border border-[var(--border)] px-3 py-2"
          >
            <option value="1">Hide completed</option>
            <option value="0">Show all</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="group">Group</label>
          <select
            id="group"
            name="group"
            defaultValue={group}
            className="min-h-11 rounded-lg border border-[var(--border)] px-3 py-2"
          >
            <option value="none">None</option>
            <option value="account">Account</option>
            <option value="assignee">Assignee</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="sort">Sort</label>
          <select
            id="sort"
            name="sort"
            defaultValue={sort}
            className="min-h-11 rounded-lg border border-[var(--border)] px-3 py-2"
          >
            <option value="deadline">Deadline</option>
            <option value="status">Status</option>
          </select>
        </div>
        <div className="flex items-end">
          <button
            type="submit"
            className="min-h-11 rounded-lg bg-[var(--accent)] px-4 py-2 font-medium text-white hover:bg-[var(--accent-hover)]"
          >
            Apply
          </button>
        </div>
      </form>

      <div className="space-y-8">
        {[...grouped.entries()].map(([label, items]) => (
          <section key={label} className="space-y-3">
            {group !== "none" ? (
              <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">{label}</h2>
            ) : null}
            <ul className="space-y-2">
              {items.map((t) => {
                const depth = taskDepth(t.id, depthMap);
                const pad = Math.max(0, depth - 1) * 12;
                return (
                  <li
                    key={t.id}
                    className="rounded-xl border border-[var(--border)] bg-[var(--background)] p-3"
                    style={{ marginLeft: pad }}
                  >
                    <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <p className="text-xs uppercase tracking-wide text-[var(--muted)]">
                          {t.rfps?.customers?.name ?? "—"} · {t.rfps?.title ?? "RFP"}
                        </p>
                        <p className="font-medium">{t.title}</p>
                        <p className="text-xs text-[var(--muted)]">
                          Assignees:{" "}
                          {(assigneesByTask.get(t.id) ?? []).map((a) => a.label).join(", ") || "—"}
                        </p>
                        <p className="text-sm text-[var(--muted)]">
                          Due{" "}
                          {new Date(t.deadline).toLocaleString(undefined, {
                            dateStyle: "medium",
                            timeStyle: "short",
                          })}
                        </p>
                        <Link href={`/rfps/${t.rfp_id}`} className="text-sm font-medium text-[var(--accent)]">
                          Open RFP
                        </Link>
                      </div>
                      <TaskStatusForm taskId={t.id} current={t.status as TaskStatus} />
                    </div>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>
    </div>
  );
}

function groupBy<T>(items: T[], key: (t: T) => string): Map<string, T[]> {
  const m = new Map<string, T[]>();
  for (const it of items) {
    const k = key(it);
    const arr = m.get(k) ?? [];
    arr.push(it);
    m.set(k, arr);
  }
  return m;
}
