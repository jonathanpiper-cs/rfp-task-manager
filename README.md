# RFP Task Manager

Next.js app for RFP-centric task management: **customers**, **RFPs**, **nested tasks**, **assignments** (with **assigned-by** provenance), **RBAC**, and hooks for **Slack** / **email** notifications. Backed by **Supabase** (Postgres + Auth). See [docs/PRD.md](docs/PRD.md) for the full product spec.

## Prerequisites

- Node 20+
- A [Supabase](https://supabase.com) project with **Google** auth enabled

## Supabase setup

1. **Auth → Providers → Google**
   - Turn **Google** **on** (if it stays off, you’ll get `validation_failed` / **Unsupported provider: provider is not enabled**).
   - Paste **Client ID** and **Client secret** from [Google Cloud Console](https://console.cloud.google.com/) → APIs & Services → Credentials → OAuth 2.0 Client ID (type: Web application).
   - Under that OAuth client, add **Authorized redirect URIs** using the value from Supabase (shown on the Google provider page), usually:
     - `https://<YOUR_PROJECT_REF>.supabase.co/auth/v1/callback`
   - Save in Supabase, then try **Continue with Google** again.
2. **SQL**: run migrations in order:
   - `supabase/migrations/20260323170000_initial_schema.sql`
   - `supabase/migrations/20260324120000_profiles_backfill_and_ensure.sql` (backfills profiles for users who signed up before the auth trigger existed)
   - `supabase/migrations/20260324140000_fix_rls_recursion_task_assignees.sql` (fixes `infinite recursion detected in policy for relation "task_assignees"` if you already applied an older `initial_schema`)
   - `supabase/migrations/20260324160000_bootstrap_first_admin_trigger.sql` (allows the **first** admin via the app; see below)
   - `supabase/migrations/20260330120000_task_templates.sql` (**task templates** + `apply_task_template` RPC for optional task trees on new RFPs)
3. If your Postgres version errors on `execute function` in triggers, replace with `execute procedure` for the same function names (older Postgres).

### Roles: member, manager, admin

- **Member** — default after signup; sees assigned work and Settings.
- **Manager** — can manage customers, RFPs, tasks, and assignments (`/customers`, `/work`, etc.).
- **Admin** — everything managers can do, plus `/admin` (org email defaults, max task depth, **task templates** under `/admin/task-templates`).

**Becoming the first admin**

1. Run migration `20260324160000_bootstrap_first_admin_trigger.sql` (or use a fresh `initial_schema.sql` that already includes the updated trigger).
2. In the app, open **Settings**. If no user has `role = 'admin'` yet, you’ll see **Become organization admin** — use it once.

**Promoting yourself or others with SQL** (always works if you have SQL access):

```sql
update public.profiles set role = 'admin' where email = 'you@contentstack.com';
-- or manager:
update public.profiles set role = 'manager' where email = 'teammate@contentstack.com';
```

Only **admins** can change other people’s roles from the app DB rules; there is no user-management UI yet—use SQL for additional promotions after the first admin exists.

## Local development

```bash
cp .env.example .env.local
# fill NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000). Sign in with Google using a **@contentstack.com** account.

### “I sign in but always return to `/login`”

1. **Session cookies:** The OAuth callback must set cookies on the redirect response (fixed in `app/auth/callback/route.ts`). If you changed that file, compare it to the repo version.
2. **No profile row:** The `handle_new_user` trigger only runs when a row is **first** inserted into `auth.users`. If you created your account **before** running `initial_schema.sql`, no profile was ever inserted.
   - Run **`supabase/migrations/20260324120000_profiles_backfill_and_ensure.sql`** in the SQL editor (backfills existing users + adds `ensure_my_profile()`).
   - After that, loading the app calls `ensure_my_profile` automatically if a row is still missing.

## Environment variables

| Variable | Required | Purpose |
|----------|----------|---------|
| `NEXT_PUBLIC_SUPABASE_URL` | yes | Supabase project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | yes | Supabase anon key |
| `CRON_SECRET` | no | Protects `POST /api/internal/jobs/reminders` |
| `NEXT_PUBLIC_SITE_URL` | optional | Useful for OAuth in some deployments |

## API (v1)

- `GET /api/v1/me` — `Authorization: Bearer <supabase_access_token>`
- `GET /api/v1/tasks?scope=mine` — assignments for the current user
- `GET /api/v1/tasks?scope=all` — all tasks (managers/admins only)

## Jobs / scheduler

Reminder logic is stubbed in `lib/jobs/scheduler.ts`. Point **Vercel Cron**, **pg_cron** HTTP, or Launch cron at:

`POST /api/internal/jobs/reminders` with header `x-cron-secret: <CRON_SECRET>` or `Authorization: Bearer <CRON_SECRET>`.

## Project layout

- `app/` — App Router UI, server actions, API routes
- `lib/auth/` — session helpers, domain check
- `lib/data/` — shared types
- `lib/notifications/` — notifier interfaces + console implementations
- `lib/jobs/` — scheduler / reminder contract
- `lib/supabase/` — browser + server Supabase clients
- `supabase/migrations/` — schema, RLS, triggers

## Contentstack Launch

Build with `npm run build` and deploy the Next.js output. Set the same env vars in Launch; no host-specific code is required beyond env configuration.
