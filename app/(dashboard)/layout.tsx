import { redirect } from "next/navigation";
import { getSessionGate } from "@/lib/auth/session";
import { AppNav } from "@/components/AppNav";

/** Auth + Supabase reads must not be cached; stale RSC after mutations looks like “save did nothing”. */
export const dynamic = "force-dynamic";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const gate = await getSessionGate();
  if (!gate.ok) {
    if (gate.reason === "no_profile") {
      redirect("/login?error=no_profile");
    }
    redirect("/login");
  }
  const ctx = gate.ctx;

  return (
    <div className="min-h-full bg-[var(--background)] text-[var(--foreground)]">
      <AppNav profile={ctx.profile} email={ctx.email} />
      <div className="mx-auto max-w-5xl px-4 py-6">{children}</div>
    </div>
  );
}
