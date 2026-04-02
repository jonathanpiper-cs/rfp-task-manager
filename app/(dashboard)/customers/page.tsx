import { redirect } from "next/navigation";
import Link from "next/link";
import { getSessionContext, isPrivileged } from "@/lib/auth/session";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createCustomer } from "@/app/actions/customers";

export default async function CustomersPage() {
  const ctx = await getSessionContext();
  if (!ctx) redirect("/login");
  if (!isPrivileged(ctx.profile.role)) redirect("/my-tasks");

  const supabase = await createSupabaseServerClient();
  const { data: customers, error } = await supabase.from("customers").select("*").order("name");
  if (error) {
    return <p className="text-sm text-red-400">{error.message}</p>;
  }

  return (
    <div className="space-y-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Customers</h1>
        <p className="mt-1 text-sm text-[var(--muted)]">
          Accounts, Slack channel IDs, and per-customer RFP email routing.
        </p>
      </header>

      <section className="rounded-2xl border border-[var(--border)] bg-[var(--surface)]/30 p-4">
        <h2 className="text-sm font-semibold">New customer</h2>
        <form action={createCustomer} className="mt-4 grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="name" className="block text-sm font-medium text-[var(--foreground)]">
              Name
            </label>
            <input
              id="name"
              name="name"
              required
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
              placeholder="C01234567"
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="slack_channel_name" className="block text-sm font-medium">
              Channel label (optional)
            </label>
            <input
              id="slack_channel_name"
              name="slack_channel_name"
              placeholder="#customer-rfp"
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="rfp_email_recipients" className="block text-sm font-medium">
              Extra RFP status emails (comma-separated)
            </label>
            <input
              id="rfp_email_recipients"
              name="rfp_email_recipients"
              className="mt-1 w-full min-h-11 rounded-lg border border-[var(--border)] bg-[var(--background)] px-3 py-2 text-sm"
            />
          </div>
          <div className="flex items-center gap-2 sm:col-span-2">
            <input id="exclude" type="checkbox" name="rfp_email_exclude_org_defaults" className="h-4 w-4" />
            <label htmlFor="exclude" className="text-sm">
              Do not include organization default RFP email recipients for this customer
            </label>
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              className="rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-white hover:bg-[var(--accent-hover)]"
            >
              Create customer
            </button>
          </div>
        </form>
      </section>

      <ul className="space-y-2">
        {(customers ?? []).map((c) => (
          <li key={c.id as string}>
            <Link
              href={`/customers/${c.id}`}
              className="flex items-center justify-between rounded-xl border border-[var(--border)] bg-[var(--background)] px-4 py-3 text-sm hover:bg-[var(--surface)]"
            >
              <span className="font-medium">{c.name as string}</span>
              <span className="text-[var(--muted)]">View</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
