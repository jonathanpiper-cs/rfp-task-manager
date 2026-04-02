"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const stepSchema = z.object({
  clientId: z.string().min(1),
  parentClientId: z.string().nullable(),
  title: z.string().min(1),
  notes: z.string().optional().nullable(),
  sortOrder: z.number().int(),
  deadlineAnchor: z.enum(["rfp_deadline", "rfp_created_at"]),
  offsetDays: z.number().int(),
  assigneeIds: z.array(z.string().uuid()),
});

const savePayloadSchema = z.object({
  templateId: z.string().uuid().nullable(),
  name: z.string().min(1),
  description: z.string().optional().nullable(),
  steps: z.array(stepSchema),
});

function topoSortSteps<
  T extends { clientId: string; parentClientId: string | null; sortOrder: number },
>(steps: T[]): T[] | null {
  const ids = new Set(steps.map((s) => s.clientId));
  const children = new Map<string | null, T[]>();
  for (const s of steps) {
    const p = s.parentClientId;
    if (p != null && !ids.has(p)) return null;
    const list = children.get(p) ?? [];
    list.push(s);
    children.set(p, list);
  }
  for (const list of children.values()) {
    list.sort((a, b) => a.sortOrder - b.sortOrder || a.clientId.localeCompare(b.clientId));
  }
  const out: T[] = [];
  const queue: (string | null)[] = [null];
  const seen = new Set<string>();
  while (queue.length > 0) {
    const parent = queue.shift()!;
    const batch = children.get(parent) ?? [];
    for (const s of batch) {
      if (seen.has(s.clientId)) return null;
      seen.add(s.clientId);
      out.push(s);
      queue.push(s.clientId);
    }
  }
  if (out.length !== steps.length) return null;
  return out;
}

function maxTreeDepth(steps: { clientId: string; parentClientId: string | null }[]): number {
  const depth = new Map<string, number>();
  const byId = new Map(steps.map((s) => [s.clientId, s]));
  function d(id: string): number {
    const cached = depth.get(id);
    if (cached != null) return cached;
    const s = byId.get(id);
    if (!s) return 0;
    const v = s.parentClientId == null ? 1 : d(s.parentClientId) + 1;
    depth.set(id, v);
    return v;
  }
  let m = 0;
  for (const s of steps) {
    m = Math.max(m, d(s.clientId));
  }
  return m;
}

export async function saveTaskTemplate(json: string) {
  const ctx = await getSessionContext();
  if (!ctx || ctx.profile.role !== "admin") throw new Error("Forbidden");
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    throw new Error("Invalid JSON");
  }
  const parsed = savePayloadSchema.safeParse(raw);
  if (!parsed.success) throw new Error("Invalid template payload");

  const { templateId, name, description, steps } = parsed.data;
  if (steps.length === 0) throw new Error("Add at least one step");

  const ordered = topoSortSteps(steps);
  if (!ordered) throw new Error("Invalid step hierarchy (cycle or bad parent)");

  const supabase = await createSupabaseServerClient();
  const { data: org } = await supabase.from("org_settings").select("max_task_nesting_depth").eq("id", 1).single();
  const maxD = (org?.max_task_nesting_depth as number) ?? 3;
  if (maxTreeDepth(ordered) > maxD) {
    throw new Error(`Template exceeds org max nesting depth (${maxD})`);
  }

  let tid = templateId;
  if (!tid) {
    const { data: ins, error: e1 } = await supabase
      .from("task_templates")
      .insert({ name, description: description ?? null })
      .select("id")
      .single();
    if (e1) throw new Error(e1.message);
    tid = ins?.id as string;
  } else {
    const { error: e2 } = await supabase
      .from("task_templates")
      .update({ name, description: description ?? null })
      .eq("id", tid);
    if (e2) throw new Error(e2.message);
  }

  const { error: delErr } = await supabase.from("task_template_steps").delete().eq("template_id", tid);
  if (delErr) throw new Error(delErr.message);

  const clientToDb = new Map<string, string>();
  for (const s of ordered) {
    const parentDb =
      s.parentClientId == null ? null : (clientToDb.get(s.parentClientId) ?? null);
    if (s.parentClientId != null && parentDb == null) throw new Error("Parent mapping error");

    const { data: row, error: insStep } = await supabase
      .from("task_template_steps")
      .insert({
        template_id: tid,
        parent_step_id: parentDb,
        sort_order: s.sortOrder,
        title: s.title,
        notes: s.notes ?? null,
        deadline_anchor: s.deadlineAnchor,
        offset_days: s.offsetDays,
      })
      .select("id")
      .single();
    if (insStep) throw new Error(insStep.message);
    const sid = row?.id as string;
    clientToDb.set(s.clientId, sid);

    if (s.assigneeIds.length > 0) {
      const assignRows = s.assigneeIds.map((user_id) => ({ step_id: sid, user_id }));
      const { error: aErr } = await supabase.from("task_template_step_assignees").insert(assignRows);
      if (aErr) throw new Error(aErr.message);
    }
  }

  revalidatePath("/admin/task-templates");
  revalidatePath(`/admin/task-templates/${tid}`);
  revalidatePath("/admin");
  return { id: tid };
}

export async function deleteTaskTemplate(templateId: string) {
  const ctx = await getSessionContext();
  if (!ctx || ctx.profile.role !== "admin") throw new Error("Forbidden");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("task_templates").delete().eq("id", templateId);
  if (error) throw new Error(error.message);
  revalidatePath("/admin/task-templates");
  revalidatePath("/admin");
}

export async function deleteTaskTemplateForm(templateId: string, formData: FormData) {
  void formData;
  await deleteTaskTemplate(templateId);
}
