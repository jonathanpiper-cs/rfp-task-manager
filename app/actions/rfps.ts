"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionContext, isPrivileged } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { consoleEmailNotifier } from "@/lib/notifications/consoleEmail";
import { notifyAssignmentsForTask } from "@/app/actions/tasks";
import type { RfpStatus } from "@/lib/data/types";

const rfpSchema = z.object({
  customer_id: z.string().uuid(),
  title: z.string().min(1),
  deadline: z.string().min(1),
  status: z.enum(["draft", "in_progress", "submitted", "completed", "archived"]),
  arphie_url: z.string().optional().nullable(),
  arphie_external_id: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

function resolveRecipients(args: {
  orgEmails: string[];
  customerEmails: string[];
  excludeOrg: boolean;
}): string[] {
  const base = args.excludeOrg ? [] : args.orgEmails;
  return Array.from(new Set([...base, ...args.customerEmails].map((e) => e.trim()).filter(Boolean)));
}

export async function createRfp(formData: FormData) {
  const ctx = await getSessionContext();
  if (!ctx || !isPrivileged(ctx.profile.role)) throw new Error("Forbidden");
  const templateRaw = formData.get("task_template_id");
  const taskTemplateId =
    templateRaw != null && String(templateRaw).trim() !== ""
      ? String(templateRaw)
      : null;
  const templateParse = taskTemplateId
    ? z.string().uuid().safeParse(taskTemplateId)
    : { success: true as const, data: null as string | null };
  if (!templateParse.success) throw new Error("Invalid task template");

  const parsed = rfpSchema.safeParse({
    customer_id: formData.get("customer_id"),
    title: formData.get("title"),
    deadline: formData.get("deadline"),
    status: formData.get("status") ?? "draft",
    arphie_url: formData.get("arphie_url") || null,
    arphie_external_id: formData.get("arphie_external_id") || null,
    notes: formData.get("notes") || null,
  });
  if (!parsed.success) throw new Error("Invalid RFP");
  const supabase = await createSupabaseServerClient();
  const { data: rfpRow, error } = await supabase
    .from("rfps")
    .insert({
      customer_id: parsed.data.customer_id,
      title: parsed.data.title,
      deadline: new Date(parsed.data.deadline).toISOString(),
      status: parsed.data.status,
      arphie_url: parsed.data.arphie_url,
      arphie_external_id: parsed.data.arphie_external_id,
      notes: parsed.data.notes,
    })
    .select("id")
    .single();
  if (error) throw new Error(error.message);
  const rfpId = rfpRow?.id as string;

  if (templateParse.data) {
    const { data: notifyRows, error: applyErr } = await supabase.rpc("apply_task_template", {
      p_rfp_id: rfpId,
      p_template_id: templateParse.data,
    });
    if (applyErr) throw new Error(applyErr.message);

    type ApplyRow = { created_task_id: string; assignee_user_id: string };
    const rows = (notifyRows ?? []) as ApplyRow[];
    const byTask = new Map<string, string[]>();
    for (const row of rows) {
      if (!row.created_task_id || !row.assignee_user_id) continue;
      const list = byTask.get(row.created_task_id) ?? [];
      list.push(row.assignee_user_id);
      byTask.set(row.created_task_id, list);
    }
    for (const [taskId, userIds] of byTask) {
      await notifyAssignmentsForTask(taskId, userIds);
    }
  }

  revalidatePath(`/customers/${parsed.data.customer_id}`);
  revalidatePath(`/rfps/${rfpId}`, "page");
  revalidatePath("/work");
}

export async function updateRfp(rfpId: string, formData: FormData) {
  const ctx = await getSessionContext();
  if (!ctx || !isPrivileged(ctx.profile.role)) throw new Error("Forbidden");
  const parsed = rfpSchema.safeParse({
    customer_id: formData.get("customer_id"),
    title: formData.get("title"),
    deadline: formData.get("deadline"),
    status: formData.get("status"),
    arphie_url: formData.get("arphie_url") || null,
    arphie_external_id: formData.get("arphie_external_id") || null,
    notes: formData.get("notes") || null,
  });
  if (!parsed.success) throw new Error("Invalid RFP");
  const supabase = await createSupabaseServerClient();

  const { data: before } = await supabase
    .from("rfps")
    .select("status, customer_id")
    .eq("id", rfpId)
    .single();
  if (!before) throw new Error("RFP not found");

  const customerId = parsed.data.customer_id ?? (before.customer_id as string);

  const { error } = await supabase
    .from("rfps")
    .update({
      title: parsed.data.title,
      deadline: new Date(parsed.data.deadline).toISOString(),
      status: parsed.data.status,
      arphie_url: parsed.data.arphie_url,
      arphie_external_id: parsed.data.arphie_external_id,
      notes: parsed.data.notes,
    })
    .eq("id", rfpId);
  if (error) throw new Error(error.message);

  const oldStatus = before?.status as RfpStatus | undefined;
  const newStatus = parsed.data.status;
  if (oldStatus !== newStatus) {
    const { data: org } = await supabase.from("org_rfp_email_settings").select("*").eq("id", 1).single();
    const { data: customer } = await supabase
      .from("customers")
      .select("name, rfp_email_recipients, rfp_email_exclude_org_defaults")
      .eq("id", customerId)
      .single();
    const triggers = (org?.trigger_statuses ?? []) as RfpStatus[];
    if (triggers.includes(newStatus)) {
      const to = resolveRecipients({
        orgEmails: org?.default_emails ?? [],
        customerEmails: customer?.rfp_email_recipients ?? [],
        excludeOrg: customer?.rfp_email_exclude_org_defaults ?? false,
      });
      if (to.length > 0) {
        await consoleEmailNotifier.sendRfpStatusEmail({
          to,
          rfpTitle: parsed.data.title,
          customerName: customer?.name ?? "Customer",
          newStatus,
        });
      }
    }
  }

  revalidatePath(`/customers/${customerId}`);
  revalidatePath(`/rfps/${rfpId}`);
  revalidatePath("/work");
}
