"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getSessionContext } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const prefsSchema = z.object({
  slack_user_id: z.string().optional().nullable(),
  timezone: z.string().min(1),
  reminders_enabled: z.coerce.boolean(),
});

export async function updateMySettings(formData: FormData) {
  const ctx = await getSessionContext();
  if (!ctx) throw new Error("Unauthorized");
  const parsed = prefsSchema.safeParse({
    slack_user_id: formData.get("slack_user_id") || null,
    timezone: formData.get("timezone") || "UTC",
    reminders_enabled: formData.get("reminders_enabled") === "on",
  });
  if (!parsed.success) throw new Error("Invalid settings");
  const supabase = await createSupabaseServerClient();
  const nextPrefs = {
    ...(ctx.profile.notification_prefs as Record<string, unknown>),
    reminders_enabled: parsed.data.reminders_enabled,
  };
  const { error } = await supabase
    .from("profiles")
    .update({
      slack_user_id: parsed.data.slack_user_id,
      timezone: parsed.data.timezone,
      notification_prefs: nextPrefs,
    })
    .eq("id", ctx.userId);
  if (error) throw new Error(error.message);
  revalidatePath("/settings");
}
