"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * One-time bootstrap when no profile has role = admin yet.
 * DB trigger allows this update only if no other user is already admin.
 */
export async function claimFirstAdmin() {
  const ctx = await getSessionContext();
  if (!ctx) throw new Error("Unauthorized");
  if (ctx.profile.role === "admin") {
    redirect("/admin");
  }
  const supabase = await createSupabaseServerClient();
  const { data: admins, error: listErr } = await supabase.from("profiles").select("id").eq("role", "admin").limit(1);
  if (listErr) throw new Error(listErr.message);
  if ((admins?.length ?? 0) > 0) {
    throw new Error("An administrator already exists. Ask them to promote you in the database, or use SQL as documented in the README.");
  }
  const { error } = await supabase.from("profiles").update({ role: "admin" }).eq("id", ctx.userId);
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
  redirect("/admin");
}

export async function updateMaxTaskDepth(formData: FormData) {
  const ctx = await getSessionContext();
  if (!ctx || ctx.profile.role !== "admin") throw new Error("Forbidden");
  const depth = z.coerce.number().int().min(1).max(5).safeParse(formData.get("max_task_nesting_depth"));
  if (!depth.success) throw new Error("Invalid depth");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("org_settings")
    .update({ max_task_nesting_depth: depth.data })
    .eq("id", 1);
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
  revalidatePath("/rfps");
}

export async function updateOrgRfpEmails(formData: FormData) {
  const ctx = await getSessionContext();
  if (!ctx || ctx.profile.role !== "admin") throw new Error("Forbidden");
  const emailsRaw = formData.get("default_emails")?.toString() ?? "";
  const emails = emailsRaw
    .split(/[,;\n]/)
    .map((s) => s.trim())
    .filter(Boolean);
  const statuses = (formData.getAll("trigger_statuses") as string[]).filter(Boolean) as (
    | "draft"
    | "in_progress"
    | "submitted"
    | "completed"
    | "archived"
  )[];
  if (statuses.length === 0) throw new Error("Pick at least one status");
  const supabase = await createSupabaseServerClient();
  const { error } = await supabase
    .from("org_rfp_email_settings")
    .update({ default_emails: emails, trigger_statuses: statuses })
    .eq("id", 1);
  if (error) throw new Error(error.message);
  revalidatePath("/admin");
}
