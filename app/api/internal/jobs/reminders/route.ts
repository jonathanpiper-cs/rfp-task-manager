import { NextResponse } from "next/server";
import { runDueRemindersStub } from "@/lib/jobs/scheduler";

/**
 * Secured entrypoint for cron (Vercel, pg_cron HTTP call, etc.).
 * Set CRON_SECRET in env and send header x-cron-secret or Authorization: Bearer.
 */
export async function POST(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "cron_not_configured" }, { status: 503 });
  }
  const h = request.headers.get("x-cron-secret");
  const auth = request.headers.get("authorization");
  const bearer = auth?.startsWith("Bearer ") ? auth.slice(7) : null;
  if (h !== secret && bearer !== secret) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const result = await runDueRemindersStub();
  return NextResponse.json(result);
}
