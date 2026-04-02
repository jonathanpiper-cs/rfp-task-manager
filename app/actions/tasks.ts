"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionContext, isPrivileged, type SessionContext } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { consoleSlackNotifier } from "@/lib/notifications/consoleSlack";
import type { TaskStatus } from "@/lib/data/types";
import type { SupabaseClient } from "@supabase/supabase-js";

const taskCreateSchema = z.object({
  rfp_id: z.string().uuid(),
  parent_task_id: z.string().uuid().optional().nullable(),
  title: z.string().min(1),
  deadline: z.string().min(1),
  notes: z.string().optional().nullable(),
});

function parseAssigneeIdsFromFormData(formData: FormData): string[] {
  const jsonRaw = formData.get("assignee_ids");
  if (jsonRaw != null && String(jsonRaw).trim() !== "") {
    try {
      const arr = JSON.parse(String(jsonRaw)) as unknown;
      const parsed = z.array(z.string().uuid()).safeParse(arr);
      if (parsed.success) return [...new Set(parsed.data)];
    } catch {
      /* fall through */
    }
  }
  const fromRepeated = formData
    .getAll("assignee_id")
    .map((v) => String(v))
    .filter((s) => s.length > 0);
  return [...new Set(fromRepeated)];
}

async function insertTaskAssigneeRowsVerified(
  supabase: SupabaseClient,
  ctx: SessionContext,
  taskId: string,
  userIds: string[],
): Promise<void> {
  const unique = [...new Set(userIds)];
  if (unique.length === 0) return;
  const rows = unique.map((user_id) => ({
    task_id: taskId,
    user_id,
    assigned_by: ctx.userId,
  }));
  const { error } = await supabase.from("task_assignees").insert(rows);
  if (error) throw new Error(error.message);
  const { data: afterRows, error: verifyErr } = await supabase
    .from("task_assignees")
    .select("user_id")
    .eq("task_id", taskId);
  if (verifyErr) throw new Error(verifyErr.message);
  const got = new Set((afterRows ?? []).map((r) => r.user_id as string));
  for (const id of unique) {
    if (!got.has(id)) {
      throw new Error(
        "Assignees did not persist or cannot be read back. Check RLS policies on task_assignees for your role.",
      );
    }
  }
}

export async function createTask(formData: FormData) {
  const ctx = await getSessionContext();
  if (!ctx || !isPrivileged(ctx.profile.role)) throw new Error("Forbidden");
  const parentRaw = formData.get("parent_task_id");
  const parsed = taskCreateSchema.safeParse({
    rfp_id: formData.get("rfp_id"),
    parent_task_id: parentRaw && String(parentRaw) !== "" ? String(parentRaw) : null,
    title: formData.get("title"),
    deadline: formData.get("deadline"),
    notes: formData.get("notes") || null,
  });
  if (!parsed.success) throw new Error("Invalid task");
  const assigneeIds = parseAssigneeIdsFromFormData(formData);
  const assigneeParse = z.array(z.string().uuid()).safeParse(assigneeIds);
  if (!assigneeParse.success) throw new Error("Invalid assignee list");

  const supabase = await createSupabaseServerClient();
  const { data: inserted, error } = await supabase
    .from("tasks")
    .insert({
      rfp_id: parsed.data.rfp_id,
      parent_task_id: parsed.data.parent_task_id,
      title: parsed.data.title,
      deadline: new Date(parsed.data.deadline).toISOString(),
      notes: parsed.data.notes,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const taskId = inserted?.id as string;
  if (assigneeParse.data.length > 0) {
    await insertTaskAssigneeRowsVerified(supabase, ctx, taskId, assigneeParse.data);
    await sendAssignmentNotifications(supabase, ctx, taskId, assigneeParse.data);
  }
  revalidatePath(`/rfps/${parsed.data.rfp_id}`, "page");
  revalidatePath("/work");
  revalidatePath("/my-tasks");
}

const statusSchema = z.enum(["todo", "in_progress", "completed", "cancelled"]);

export async function updateTaskStatus(taskId: string, status: TaskStatus) {
  const ctx = await getSessionContext();
  if (!ctx) throw new Error("Unauthorized");
  if (!statusSchema.safeParse(status).success) throw new Error("Invalid status");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("tasks").update({ status }).eq("id", taskId);
  if (error) throw new Error(error.message);
  revalidatePath("/my-tasks");
  revalidatePath("/work");
  const { data: row } = await supabase.from("tasks").select("rfp_id").eq("id", taskId).single();
  if (row?.rfp_id) {
    revalidatePath(`/rfps/${row.rfp_id}`, "page");
  }
}

export async function submitTaskStatusForm(formData: FormData) {
  const taskId = String(formData.get("task_id") ?? "");
  const status = String(formData.get("status") ?? "") as TaskStatus;
  if (!taskId) throw new Error("Missing task");
  await updateTaskStatus(taskId, status);
}

async function sendAssignmentNotifications(
  supabase: SupabaseClient,
  ctx: SessionContext,
  taskId: string,
  notifyUserIds: string[],
) {
  if (notifyUserIds.length === 0) return;

  const { data: task } = await supabase.from("tasks").select("id, title, rfp_id").eq("id", taskId).single();
  if (!task) return;

  let rfpTitle = "RFP";
  let customerName = "Account";
  let channelId: string | null = null;
  if (task.rfp_id) {
    const { data: rfp } = await supabase
      .from("rfps")
      .select("title, customer_id")
      .eq("id", task.rfp_id)
      .single();
    rfpTitle = rfp?.title ?? rfpTitle;
    if (rfp?.customer_id) {
      const { data: customer } = await supabase
        .from("customers")
        .select("name, slack_channel_id")
        .eq("id", rfp.customer_id)
        .single();
      customerName = customer?.name ?? customerName;
      channelId = customer?.slack_channel_id ?? null;
    }
  }

  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, slack_user_id, full_name, email")
    .in("id", notifyUserIds);

  for (const p of profiles ?? []) {
    await consoleSlackNotifier.notifyTaskAssigned({
      assigneeSlackUserId: p.slack_user_id,
      channelId,
      taskTitle: task.title,
      rfpTitle,
      customerName,
      assignerName: ctx.profile.full_name ?? ctx.email,
    });
  }
}

/** Used after template apply: same Slack path as manual assignment. */
export async function notifyAssignmentsForTask(taskId: string, assigneeUserIds: string[]) {
  const ctx = await getSessionContext();
  if (!ctx) throw new Error("Unauthorized");
  const supabase = await createSupabaseServerClient();
  await sendAssignmentNotifications(supabase, ctx, taskId, [...new Set(assigneeUserIds)]);
}

/**
 * Replace all assignees for a task. Slack/email-style notifications run only for **newly added** users.
 */
export async function setTaskAssignees(taskId: string, userIds: string[]) {
  const ctx = await getSessionContext();
  if (!ctx || !isPrivileged(ctx.profile.role)) throw new Error("Forbidden");

  const parsed = z.array(z.string().uuid()).safeParse(userIds);
  if (!parsed.success) throw new Error("Invalid assignee list");

  const supabase = await createSupabaseServerClient();
  const unique = [...new Set(parsed.data)];

  const { data: beforeRows } = await supabase.from("task_assignees").select("user_id").eq("task_id", taskId);
  const beforeSet = new Set((beforeRows ?? []).map((r) => r.user_id as string));

  const { error: delErr } = await supabase.from("task_assignees").delete().eq("task_id", taskId);
  if (delErr) throw new Error(delErr.message);

  if (unique.length > 0) {
    await insertTaskAssigneeRowsVerified(supabase, ctx, taskId, unique);
  }

  const newlyAssigned = unique.filter((id) => !beforeSet.has(id));
  await sendAssignmentNotifications(supabase, ctx, taskId, newlyAssigned);

  revalidatePath("/my-tasks");
  revalidatePath("/work");
  const { data: row } = await supabase.from("tasks").select("rfp_id").eq("id", taskId).single();
  if (row?.rfp_id) {
    revalidatePath(`/rfps/${row.rfp_id}`, "page");
  }
}

export async function removeTaskAssignee(taskId: string, userId: string) {
  const ctx = await getSessionContext();
  if (!ctx || !isPrivileged(ctx.profile.role)) throw new Error("Forbidden");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("task_assignees").delete().match({ task_id: taskId, user_id: userId });
  if (error) throw new Error(error.message);
  revalidatePath("/my-tasks");
  revalidatePath("/work");
  const { data: row } = await supabase.from("tasks").select("rfp_id").eq("id", taskId).single();
  if (row?.rfp_id) {
    revalidatePath(`/rfps/${row.rfp_id}`, "page");
  }
}

export async function submitRemoveAssigneeForm(formData: FormData) {
  const taskId = String(formData.get("task_id") ?? "");
  const userId = String(formData.get("user_id") ?? "");
  if (!taskId || !userId) throw new Error("Missing fields");
  await removeTaskAssignee(taskId, userId);
}
