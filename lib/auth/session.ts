import { createSupabaseServerClient } from "@/lib/supabase/server";
import type { Profile } from "@/lib/data/types";

export type SessionContext = {
  userId: string;
  email: string;
  profile: Profile;
};

export type SessionGateResult =
  | { ok: true; ctx: SessionContext }
  | { ok: false; reason: "no_session" | "no_profile" };

/** Distinguishes missing cookies vs missing DB row (migration / trigger). */
export async function getSessionGate(): Promise<SessionGateResult> {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user?.email) {
    return { ok: false, reason: "no_session" };
  }

  let { data: profile, error } = await supabase
    .from("profiles")
    .select("*")
    .eq("id", user.id)
    .maybeSingle();

  // Trigger only runs on NEW auth.users inserts; existing users need backfill or this RPC.
  if (error || !profile) {
    const { error: rpcError } = await supabase.rpc("ensure_my_profile");
    if (!rpcError) {
      const again = await supabase.from("profiles").select("*").eq("id", user.id).maybeSingle();
      profile = again.data;
      error = again.error;
    }
  }

  if (error || !profile) {
    return { ok: false, reason: "no_profile" };
  }

  return {
    ok: true,
    ctx: {
      userId: user.id,
      email: user.email,
      profile: profile as Profile,
    },
  };
}

export async function getSessionContext(): Promise<SessionContext | null> {
  const r = await getSessionGate();
  return r.ok ? r.ctx : null;
}

export function isPrivileged(role: Profile["role"]): boolean {
  return role === "manager" || role === "admin";
}
