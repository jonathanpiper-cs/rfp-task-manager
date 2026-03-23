/**
 * Scheduler port: production wires pg_cron / Vercel cron to hit a secured job URL.
 * This module only documents the contract; wiring lives in ops + route handlers.
 */
export type ReminderJobResult = { processed: number; skipped: string };

export async function runDueRemindersStub(): Promise<ReminderJobResult> {
  return { processed: 0, skipped: "not_implemented" };
}
