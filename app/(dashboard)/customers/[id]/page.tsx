import { redirect, notFound } from "next/navigation";
import Link from "next/link";
import { getSessionContext, isPrivileged } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { updateCustomer } from "@/app/actions/customers";
import { createRfp } from "@/app/actions/rfps";

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  if (!isPrivileged(ctx.profile.role)) redirect("/my-tasks");
  const { id } = await params;

  const supabase = await createSupabaseServerClient();
  const { data: customer, error } = await supabase.from("customers").select("*").eq("id", id).single();
  if (error || !customer) notFound();

  const { data: rfps } = await supabase.from("rfps").select("*").eq("customer_id", id).order("deadline");

  const emails = (customer.rfp_email_recipients as string[] | null)?.join(", ") ?? "";

  return (
    <div className="space-y-8">
      <p>
        <Link href="/customers" className="text-sm font-medium text-sky-600 dark:text-sky-400">
          ← Customers
        </Link>
      </p>
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">{customer.name as string}</h1>
      </header>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/30 p-4">
        <h2 className="text-sm font-semibold">Edit customer</h2>
        <form action={updateCustomer.bind(null, id)} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="name" className="block text-sm font-medium">
              Name
            </label>
            <input
              id="name"
              name="name"
              required
              defaultValue={customer.name as string}
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="slack_channel_id" className="block text-sm font-medium">
              Slack channel ID
            </label>
            <input
              id="slack_channel_id"
              name="slack_channel_id"
              defaultValue={(customer.slack_channel_id as string | null) ?? ""}
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="slack_channel_name" className="block text-sm font-medium">
              Channel label
            </label>
            <input
              id="slack_channel_name"
              name="slack_channel_name"
              defaultValue={(customer.slack_channel_name as string | null) ?? ""}
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="rfp_email_recipients" className="block text-sm font-medium">
              Extra RFP status emails
            </label>
            <input
              id="rfp_email_recipients"
              name="rfp_email_recipients"
              defaultValue={emails}
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex items-center gap-2 sm:col-span-2">
            <input
              id="exclude"
              type="checkbox"
              name="rfp_email_exclude_org_defaults"
              defaultChecked={customer.rfp_email_exclude_org_defaults as boolean}
              className="h-4 w-4"
            />
            <label htmlFor="exclude" className="text-sm">
              Exclude organization default RFP emails
            </label>
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white dark:bg-sky-500"
            >
              Save
            </button>
          </div>
        </form>
      </section>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/30 p-4">
        <h2 className="text-sm font-semibold">New RFP</h2>
        <form action={createRfp} className="mt-4 grid gap-4 sm:grid-cols-2">
          <input type="hidden" name="customer_id" value={id} />
          <div className="sm:col-span-2">
            <label htmlFor="title" className="block text-sm font-medium">
              Title
            </label>
            <input
              id="title"
              name="title"
              required
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="deadline" className="block text-sm font-medium">
              Deadline
            </label>
            <input
              id="deadline"
              name="deadline"
              type="datetime-local"
              required
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="status" className="block text-sm font-medium">
              Status
            </label>
            <select
              id="status"
              name="status"
              defaultValue="draft"
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            >
              <option value="draft">Draft</option>
              <option value="in_progress">In progress</option>
              <option value="submitted">Submitted</option>
              <option value="completed">Completed</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="arphie_url" className="block text-sm font-medium">
              Arphie URL
            </label>
            <input
              id="arphie_url"
              name="arphie_url"
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="notes" className="block text-sm font-medium">
              Notes
            </label>
            <textarea
              id="notes"
              name="notes"
              rows={3}
              className="mt-1 w-full rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="rounded-lg bg-sky-600 px-4 py-2 text-sm font-medium text-white dark:bg-sky-500"
            >
              Create RFP
            </button>
          </div>
        </form>
      </section>

      <section>
        <h2 className="text-sm font-semibold text-[var(--muted)]">RFPs</h2>
        <ul className="mt-2 space-y-2">
          {(rfps ?? []).map((r) => (
            <li key={r.id as string}>
              <Link
                href={`/rfps/${r.id}`}
                className="block rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm hover:bg-[var(--surface)]"
              >
                <span className="font-medium">{r.title as string}</span>
                <span className="mt-1 block text-xs text-[var(--muted)]">
                  Due {new Date(r.deadline as string).toLocaleString()} · {r.status as string}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
