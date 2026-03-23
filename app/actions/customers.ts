"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionContext, isPrivileged } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const customerSchema = z.object({
  name: z.string().min(1),
  slack_channel_id: z.string().optional().nullable(),
  slack_channel_name: z.string().optional().nullable(),
  rfp_email_recipients: z.string().optional(), // comma-separated
  rfp_email_exclude_org_defaults: z.coerce.boolean().optional(),
});

function parseEmails(raw?: string | null): string[] {
  if (!raw?.trim()) return [];
  return raw
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
}

export async function createCustomer(formData: FormData) {
  const ctx = await getSessionContext();
  if (!ctx || !isPrivileged(ctx.profile.role)) {
    throw new Error("Forbidden");
  }
  const parsed = customerSchema.safeParse({
    name: formData.get("name"),
    slack_channel_id: formData.get("slack_channel_id") || null,
    slack_channel_name: formData.get("slack_channel_name") || null,
    rfp_email_recipients: formData.get("rfp_email_recipients")?.toString(),
    rfp_email_exclude_org_defaults: formData.get("rfp_email_exclude_org_defaults") === "on",
  });
  if (!parsed.success) throw new Error("Invalid customer");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase.from("customers").insert({
    name: parsed.data.name,
    slack_channel_id: parsed.data.slack_channel_id || null,
    slack_channel_name: parsed.data.slack_channel_name || null,
    rfp_email_recipients: parseEmails(parsed.data.rfp_email_recipients),
    rfp_email_exclude_org_defaults: parsed.data.rfp_email_exclude_org_defaults ?? false,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/customers");
}

export async function updateCustomer(customerId: string, formData: FormData) {
  const ctx = await getSessionContext();
  if (!ctx || !isPrivileged(ctx.profile.role)) {
    throw new Error("Forbidden");
  }
  const parsed = customerSchema.safeParse({
    name: formData.get("name"),
    slack_channel_id: formData.get("slack_channel_id") || null,
    slack_channel_name: formData.get("slack_channel_name") || null,
    rfp_email_recipients: formData.get("rfp_email_recipients")?.toString(),
    rfp_email_exclude_org_defaults: formData.get("rfp_email_exclude_org_defaults") === "on",
  });
  if (!parsed.success) throw new Error("Invalid customer");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("customers")
    .update({
      name: parsed.data.name,
      slack_channel_id: parsed.data.slack_channel_id || null,
      slack_channel_name: parsed.data.slack_channel_name || null,
      rfp_email_recipients: parseEmails(parsed.data.rfp_email_recipients),
      rfp_email_exclude_org_defaults: parsed.data.rfp_email_exclude_org_defaults ?? false,
    })
    .eq("id", customerId);
  if (error) throw new Error(error.message);
  revalidatePath("/customers");
  revalidatePath(`/customers/${customerId}`);
}
