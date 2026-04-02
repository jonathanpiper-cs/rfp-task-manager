import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSessionContext } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { TaskTemplateEditor, type TemplateStepDraft } from "@/components/TaskTemplateEditor";

export default async function EditTaskTemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  if (ctx.profile.role !== "admin") redirect("/my-tasks");
  const { id } = await params;

  const supabase = await createSupabaseServerClient();
  const { data: tpl, error: e1 } = await supabase.from("task_templates").select("*").eq("id", id).single();
  if (e1 || !tpl) notFound();

  const { data: stepRows } = await supabase
    .from("task_template_steps")
    .select("*")
    .eq("template_id", id)
    .order("sort_order", { ascending: true });

  const steps = (stepRows ?? []) as Array<{
    id: string;
    parent_step_id: string | null;
    sort_order: number;
    title: string;
    notes: string | null;
    deadline_anchor: string;
    offset_days: number;
  }>;
  const stepIds = steps.map((s) => s.id);
  const assignByStep = new Map<string, string[]>();
  if (stepIds.length > 0) {
    const { data: assigns } = await supabase
      .from("task_template_step_assignees")
      .select("step_id, user_id")
      .in("step_id", stepIds);
    for (const a of assigns ?? []) {
      const sid = a.step_id as string;
      const list = assignByStep.get(sid) ?? [];
      list.push(a.user_id as string);
      assignByStep.set(sid, list);
    }
  }

  const initialSteps: TemplateStepDraft[] = steps.map((s) => ({
    clientId: s.id,
    parentClientId: s.parent_step_id,
    title: s.title,
    notes: s.notes ?? "",
    sortOrder: s.sort_order,
    deadlineAnchor: s.deadline_anchor === "rfp_created_at" ? "rfp_created_at" : "rfp_deadline",
    offsetDays: s.offset_days,
    assigneeIds: assignByStep.get(s.id) ?? [],
  }));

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
      <h1 className="text-2xl font-semibold tracking-tight">Edit template</h1>
      <TaskTemplateEditor
        templateId={id}
        initialName={tpl.name as string}
        initialDescription={(tpl.description as string | null) ?? ""}
        initialSteps={initialSteps}
        profiles={(profiles ?? []).map((p) => ({
          id: p.id as string,
          fullName: p.full_name as string | null,
          email: p.email as string,
        }))}
      />
    </div>
  );
}
