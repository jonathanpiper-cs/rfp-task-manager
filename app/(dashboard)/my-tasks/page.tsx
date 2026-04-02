import { getSessionContext } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { TaskStatusForm } from "@/components/TaskStatusForm";
import { breadcrumbTitles } from "@/lib/tasks/tree";
import type { TaskRow, TaskStatus } from "@/lib/data/types";

type AssignRow = {
  assigned_at: string;
  assigned_by: string | null;
  tasks: {
    id: string;
    title: string;
    deadline: string;
    status: TaskStatus;
    notes: string | null;
    parent_task_id: string | null;
    rfp_id: string;
    rfps: {
      id: string;
      title: string;
      customers: { name: string } | null;
    } | null;
  } | null;
};

export default async function MyTasksPage({
  searchParams,
}: {
  searchParams: Promise<{ sort?: string; group?: string }>;
}) {
  const ctx = await getSessionContext();
  if (!ctx) return null;
  const sp = await searchParams;
  const sort = sp.sort === "status" ? "status" : "deadline";
  const group = sp.group === "rfp" ? "rfp" : sp.group === "account" ? "account" : "none";

  const supabase = await createSupabaseServerClient();
  const { data: rows, error } = await supabase
    .from("task_assignees")
    .select(
      `
      assigned_at,
      assigned_by,
      tasks (
        id,
        title,
        deadline,
        status,
        notes,
        parent_task_id,
        rfp_id,
        rfps (
          id,
          title,
          customers ( name )
        )
      )
    `,
    )
    .eq("user_id", ctx.userId);

  if (error) {
    return <p className="text-sm text-red-400">Could not load tasks: {error.message}</p>;
  }

  const list = (rows ?? []) as unknown as AssignRow[];
  const rfpIds = Array.from(
    new Set(
      list
        .map((r) => r.tasks?.rfp_id)
        .filter((id): id is string => Boolean(id)),
    ),
  );

  let taskMap = new Map<string, TaskRow>();
  if (rfpIds.length > 0) {
    const { data: allTasks } = await supabase.from("tasks").select("*").in("rfp_id", rfpIds);
    taskMap = new Map((allTasks as TaskRow[] | null)?.map((t) => [t.id, t]) ?? []);
  }

  const assignerIds = Array.from(
    new Set(list.map((r) => r.assigned_by).filter((id): id is string => Boolean(id))),
  );
  let assignerNames = new Map<string, string>();
  if (assignerIds.length > 0) {
    const { data: profs } = await supabase
      .from("profiles")
      .select("id, full_name, email")
      .in("id", assignerIds);
    assignerNames = new Map(
      (profs ?? []).map((p) => [p.id as string, (p.full_name as string | null) ?? (p.email as string)]),
    );
  }

  const enriched = list
    .filter((r) => r.tasks)
    .map((r) => {
      const t = r.tasks!;
      const crumb = breadcrumbTitles(t.id, taskMap);
      return {
        key: `${t.id}-${r.assigned_at}`,
        account: t.rfps?.customers?.name ?? "—",
        rfpTitle: t.rfps?.title ?? "—",
        taskTitle: t.title,
        breadcrumb: crumb,
        deadline: t.deadline,
        status: t.status,
        notes: t.notes,
        taskId: t.id,
        assignedBy: r.assigned_by ? (assignerNames.get(r.assigned_by) ?? "—") : "System / API",
      };
    });

  enriched.sort((a, b) => {
    if (sort === "status") {
      return a.status.localeCompare(b.status);
    }
    return new Date(a.deadline).getTime() - new Date(b.deadline).getTime();
  });

  const grouped =
    group === "account"
      ? groupBy(enriched, (r) => r.account)
      : group === "rfp"
        ? groupBy(enriched, (r) => r.rfpTitle)
        : new Map([["All tasks", enriched]]);

  return (
    <div className="space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">My tasks</h1>
        <p className="text-sm text-[var(--muted)]">
          Work assigned to you, with account context and who assigned you.
        </p>
      </header>

      <form className="flex flex-wrap gap-3 text-sm" method="get">
        <div className="flex flex-col gap-1">
          <label htmlFor="sort" className="text-[var(--muted)]">
            Sort
          </label>
          <select
            id="sort"
            name="sort"
            defaultValue={sort}
            className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          >
            <option value="deadline">Deadline</option>
            <option value="status">Status</option>
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="group" className="text-[var(--muted)]">
            Group
          </label>
          <select
            id="group"
            name="group"
            defaultValue={group}
            className="min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2"
          >
            <option value="none">None</option>
            <option value="account">Account</option>
            <option value="rfp">RFP</option>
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

      {enriched.length === 0 ? (
        <p className="rounded-xl border border-dashed border-[var(--border)] p-6 text-center text-sm text-[var(--muted)]">
          You have no assignments yet. When a manager adds you to a task, it will show up here.
        </p>
      ) : (
        <div className="space-y-8">
          {[...grouped.entries()].map(([label, items]) => (
            <section key={label} className="space-y-3">
              {group !== "none" ? (
                <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--muted)]">
                  {label}
                </h2>
              ) : null}
              <ul className="space-y-3">
                {items.map((row) => (
                  <li
                    key={row.key}
                    className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/40 p-4 shadow-sm"
                  >
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                      <div className="min-w-0 space-y-1">
                        <p className="text-xs font-medium uppercase tracking-wide text-[var(--muted)]">
                          {row.account}
                        </p>
                        <p className="text-sm text-[var(--muted)]">{row.rfpTitle}</p>
                        <p className="text-base font-semibold leading-snug">{row.taskTitle}</p>
                        {row.breadcrumb !== row.taskTitle ? (
                          <p className="text-xs text-[var(--muted)]">Path: {row.breadcrumb}</p>
                        ) : null}
                        <p className="text-xs text-[var(--muted)]">
                          Assigned by <span className="font-medium text-[var(--foreground)]">{row.assignedBy}</span>
                        </p>
                        {row.notes ? (
                          <p className="text-sm text-[var(--muted)] line-clamp-3" title={row.notes}>
                            {row.notes}
                          </p>
                        ) : null}
                        <p className="text-sm">
                          Due{" "}
                          <time dateTime={row.deadline}>
                            {new Date(row.deadline).toLocaleString(undefined, {
                              dateStyle: "medium",
                              timeStyle: "short",
                            })}
                          </time>
                        </p>
                      </div>
                      <TaskStatusForm taskId={row.taskId} current={row.status} />
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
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
