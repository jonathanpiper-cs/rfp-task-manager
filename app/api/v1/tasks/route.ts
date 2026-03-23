import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

/**
 * GET /api/v1/tasks?scope=mine|all
 * Bearer JWT must be a valid Supabase session token.
 */
export async function GET(request: Request) {
  const auth = request.headers.get("authorization");
  const token = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !anon || !token) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const supabase = createClient(url, anon, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const {
    data: { user },
    error: userErr,
  } = await supabase.auth.getUser(token);
  if (userErr || !user) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const scope = searchParams.get("scope") ?? "mine";

  if (scope === "all") {
    const { data: profile } = await supabase.from("profiles").select("role").eq("id", user.id).single();
    const role = profile?.role as string | undefined;
    if (role !== "manager" && role !== "admin") {
      return NextResponse.json({ error: "forbidden" }, { status: 403 });
    }
    const { data, error } = await supabase
      .from("tasks")
      .select(
        `
        id,
        rfp_id,
        parent_task_id,
        title,
        deadline,
        status,
        notes,
        rfps ( id, title, customers ( name ) )
      `,
      )
      .order("deadline", { ascending: true });
    if (error) return NextResponse.json({ error: error.message }, { status: 400 });
    return NextResponse.json({ tasks: data ?? [] });
  }

  const { data, error } = await supabase
    .from("task_assignees")
    .select(
      `
      assigned_at,
      assigned_by,
      tasks (
        id,
        rfp_id,
        parent_task_id,
        title,
        deadline,
        status,
        notes,
        rfps ( id, title, customers ( name ) )
      )
    `,
    )
    .eq("user_id", user.id);
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ assignments: data ?? [] });
}
