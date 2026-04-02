import Link from "next/link";
import { redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { TaskTemplateEditor } from "@/components/TaskTemplateEditor";

export default async function NewTaskTemplatePage() {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  if (ctx.profile.role !== "admin") redirect("/my-tasks");

  const supabase = await createSupabaseServerClient();
  const { data: profiles } = await supabase
    .from("profiles")
    .select("id, full_name, email")
    .order("full_name", { ascending: true });

  return (
    <div className="space-y-6">
      <p>
        <Link href="/admin/task-templates" className="text-sm font-medium text-[var(--accent)]">
          ← Task templates
        </Link>
      </p>
      <h1 className="text-2xl font-semibold tracking-tight">New task template</h1>
      <TaskTemplateEditor
        templateId={null}
        initialName=""
        initialDescription=""
        initialSteps={[]}
        profiles={(profiles ?? []).map((p) => ({
          id: p.id as string,
          fullName: p.full_name as string | null,
          email: p.email as string,
        }))}
      />
    </div>
  );
}
