import type { TaskRow } from "@/lib/data/types";

export function taskDepth(taskId: string, byId: Map<string, TaskRow>): number {
  let d = 0;
  let cur: string | null = taskId;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const row = byId.get(cur);
    if (!row) break;
    d += 1;
    cur = row.parent_task_id;
  }
  return d;
}

export function breadcrumbTitles(taskId: string, byId: Map<string, TaskRow>): string {
  const parts: string[] = [];
  let cur: string | null = taskId;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const row = byId.get(cur);
    if (!row) break;
    parts.unshift(row.title);
    cur = row.parent_task_id;
  }
  return parts.join(" → ");
}
