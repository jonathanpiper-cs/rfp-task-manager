---
name: RFP Task Manager PRD
overview: A greenfield PRD and architecture for an RFP-centric task platform on Next.js + Supabase, with abstraction layers for data and auth, Google SSO restricted to @contentstack.com, RBAC (including assignee-or-privileged task status updates), nested tasks (depth configurable per org), assignment provenance (assigned by), Slack and email notifications, and an API-first design suitable for future automation and Contentstack Launch.
todos:
  - id: bootstrap-next-supabase
    content: Scaffold Next.js (App Router) + Supabase client, env template, and folder layout (lib/auth, lib/data interfaces + supabase impl)
    status: completed
  - id: schema-rls
    content: "Author Postgres schema migrations: customers, rfps, tasks (parent_task_id, depth checks vs org max), task_assignees (assigned_by, assigned_at), profiles/roles, org settings (max_task_nesting_depth), org + customer RFP email config; RLS including assignee-or-privileged task status updates"
    status: completed
  - id: auth-google-domain
    content: Wire Google OAuth via Supabase + AuthProvider abstraction + middleware/callback enforcing @contentstack.com
    status: completed
  - id: core-ui-views
    content: Build mobile-first My tasks (incl. Assigned by) + nested task trees + privileged system views (sort/group/hide completed) with Todoist-inspired patterns
    status: completed
  - id: api-v1
    content: Expose /api/v1 REST (or RPC) routes delegating to repositories for future automation
    status: completed
  - id: notifications
    content: Slack on assignment + channel-picker API when integrated; reminder runner behind Scheduler port + user prefs; RFP status email via EmailNotifier with org + per-customer recipient resolution
    status: completed
  - id: docs-prd
    content: Commit PRD to docs/PRD.md and add README runbook for local dev and Launch-oriented env vars
    status: completed
isProject: false
---

# RFP Task Manager — PRD and implementation plan

## Product requirements document (PRD)

### 1. Background and problem

The team completes RFPs in **Arphie**, which lacks structured task management (assignment, deadlines, completion, notifications). **Monday.com** is used as a workaround but fails on hierarchy depth, **no self-serve writes** for members, and **no role-based views**. This product replaces that gap with a dedicated system: customers, RFPs, hierarchical tasks, assignments, deadlines, status, and notifications—while remaining **API-driven** for future automation.

### 2. Goals

- Give **privileged users** full CRUD over customers, RFPs, and tasks, with sensible constraints (e.g. task deadline before RFP deadline).
- Give **all authenticated users** a clear **“My work”** view of assigned tasks with sorting/grouping.
- Enforce **RBAC** so managers/admins see operational views; members see scoped data appropriate to role.
- Deliver **Slack** notifications on assignment and **user-configurable** reminder schedules before task/RFP due dates (with sensible defaults and opt-out).
- Deliver **email** notifications to configured addresses when **RFP status** changes in meaningful ways (e.g. completed).
- Build **mobile-first**, calm, obvious UI (inspiration: **Todoist**—clarity, hierarchy, quick filters).
- Implement **Google authentication** restricted to `**@contentstack.com`**, with an **auth abstraction** so the identity provider can change later.
- Implement a **data access abstraction** so persistence can move without rewriting the app core.
- Target **Next.js** app + **Supabase** (Postgres, Auth, optional Edge Functions) for local dev now; **Contentstack Launch** later (env-based config, no hard-coded hosting assumptions).

### 3. Non-goals (initial release)

- Replacing Arphie or embedding its editor.
- Full project management (Gantt, resource leveling, time tracking).
- Building a generic Monday clone; scope stays **RFP + task** centric.

### 4. Personas and roles (RBAC)


| Role        | Capabilities (summary)                                                                                                                                                                               |
| ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Member**  | View tasks assigned to them; configure **own** Slack/notification settings; **update task status only if assigned** to that task; cannot edit customers/RFPs/tasks they do not own per policy below. |
| **Manager** | Create/edit **customers**, **RFPs**, **tasks**; assign users (many-to-many); set RFP and task status; view **all** tasks with admin-style sorts/filters.                                             |
| **Admin**   | Everything **Manager** can do, plus **Admin panel**: global/org **email notification** targets and templates/flags for RFP status events; future admin-only features.                                |


**Authorization rule — task status (confirmed):**  
A user may change a task’s **status** if **either** (a) they are **assigned** to that task, **or** (b) they are a **privileged user** (Manager or Admin). An unprivileged user who is **not** assigned **cannot** change that task’s status.  
*(Other fields—title, deadline, notes, assignments—remain privileged-only unless you later expand Member permissions.)*

**RLS / service-layer enforcement:** Express this as a single predicate, e.g. `is_privileged(user) OR user_id IN (task_assignees)`, enforced in Postgres RLS and mirrored in the repository/API layer for defense in depth.

### 5. Core entities

- **Customer (Account)**  
  - Fields: name, identifiers as needed, **`slack_channel_id`** (canonical storage; Slack’s `C…` / conversation ID used for all API posts), optional **denormalized display name** for the channel (for UI labels only; not used as the API key), metadata, `created_at` / `updated_at`.  
  - **Channel selection UX:** When a **Slack workspace integration** is configured (workspace OAuth / bot token with appropriate scopes), **Managers and Admins** pick the channel from a **searchable modal list** of channels (familiar names; persisted value remains **channel ID**). If the integration is unavailable, users may **paste a channel ID**; documentation explains how to copy ID from Slack (channel details / “Copy link” / developer-facing steps).  
  - Used for grouping and notifications context.
- **RFP**  
  - Belongs to **Customer**.  
  - Fields: title, **deadline**, **status** (enumerated lifecycle), optional **Arphie link** (URL and/or external id—see §7), notes.  
  - Constraint: task deadlines ≤ RFP deadline (DB check or app validation + trigger).
- **Task**  
  - Belongs to **RFP**; may be **nested** under another task to form a tree.  
  - Fields: title, **deadline** (required, must be ≤ parent RFP deadline), **status**, **notes** (rich text optional later; plain text MVP), optional **`parent_task_id`** (null = top-level task under the RFP).  
  - **Nesting depth:** Up to **N** levels of tasks under a single RFP, where **N is configurable** (not a hard-coded constant in application code). Product default **N = 3** (levels **1 → 2 → 3** under the RFP: root task, child, grandchild). The limit is enforced at **create/move** time using the **current** configured value (e.g. `org_settings.max_task_nesting_depth` or equivalent), **Admin-editable** within a sensible bounded range (e.g. 1–5) to prevent runaway trees.  
  - **Assignments:** many-to-many **User ↔ Task** (multiple assignees). Each **assignment row** records **`assigned_by`** (user id of the actor who added that assignee) and **`assigned_at`**. Re-adding or changing assignees updates or preserves history per product rule: **at minimum**, the **current** assignee list shows **who assigned each user** to that task (if the same user is removed and re-added, the latest `assigned_by` applies). **API/system** assignments may use a designated system actor or nullable `assigned_by` with explicit policy in implementation notes.
  - **Create with assignees:** privileged users may set **initial assignees** in the same flow as **creating** a task; notifications behave like any other new assignment.
- **Task template**  
  - **Admin-defined** reusable definition used when **creating an RFP** (optional).  
  - Fields: **name**, optional **description**, and an ordered **tree of steps** (same nesting rules as real tasks relative to org **`max_task_nesting_depth`**).  
  - Each **step** has: **title**, optional **notes**, **parent step** (for hierarchy within the template), **deadline anchor** (**RFP deadline** or **RFP creation time**), **integer offset in days** (negative = before the anchor, positive = after), and **default assignees** (profile ids).  
  - **Apply:** on RFP creation, selecting a template creates real **tasks** under that RFP with computed deadlines (**clamped** to the RFP deadline so DB rules stay satisfied), inserts **task_assignees** with **`assigned_by`** set to the acting user, and fires **assignment notifications** like manual assignment.
- **User profile**  
  - Linked to auth user id; fields: display name, **Slack user id** (for DMs or mentions), notification preferences JSON, role.

### 6. Functional requirements

**Privileged (Manager/Admin)**

1. Create/edit **Customer** (set **`slack_channel_id`** via **Slack channel picker** when integration is enabled, or paste ID; see §5).
2. Create/edit **RFP** attached to customer; set **deadline** and **status**; optionally choose a **task template** so the system creates an initial task tree and default assignees when the RFP is created.
3. Create/edit **Tasks** on an RFP—including **subtasks** under an existing task—subject to the configured **maximum task nesting depth**; set task **deadline** (validated vs RFP), **notes**, **status**; optionally set **assignees at creation time**. Moving a task in the tree must not violate max depth.  
4. **Assign** one or more users per task (including after create); each assignment stores **assigned by** (acting user) and timestamp so **assignees always know who assigned them**.
5. **System view:** sort/filter by **customer**, **RFP deadline**, and **completion proxy** (e.g. % of **leaf** or **all** tasks in terminal “completed” status—define one rule in implementation and keep consistent in UI copy).  
6. **Task operations view:** sort by deadline; **group by account** or **assignee**; **hide completed** tasks.

**Admin-only**

1. **Admin panel:** configure **organization-default** email recipients and which **RFP statuses** trigger email (e.g. “Completed”).  
2. **Per-customer email:** each **Customer** record supports **per-customer RFP status email configuration**: optional additional recipients and/or a flag to **exclude organization defaults** for that customer only (so stakeholders can be account-specific without spamming the global list). Effective recipient set is computed deterministically (merge + dedupe, or customer-only when opted in).  
3. **Task tree policy:** configure **`max_task_nesting_depth`** (or equivalent) for the organization—**not** hard-coded in source; default **3** levels under the RFP.  
4. **Task templates:** create, edit, and delete **task templates** (name, description, hierarchical steps, relative deadlines, default assignees). **Managers** can **read** templates and **apply** them when creating an RFP; only **admins** can change template definitions.  
5. Room for future admin settings (feature flags, integration keys).

**All users**

1. **My tasks:** list all tasks where user is assignee; columns: **Account**, **RFP title**, **task name** (with **indentation or breadcrumbs** for nested tasks, e.g. parent → child), **deadline**, **status**, **Assigned by** (display name of the user who assigned *this* user to the task), **notes** (truncated with expand).
2. Sort by deadline; group by **account** or **RFP**; sort/filter by **status**.
3. **Settings:** personal **Slack notification** preferences—**default reminder schedule** before task/RFP due dates with **per-user opt-out** or customization.

**Notifications**

1. **Slack:** notify user when **newly assigned** to a task (and optionally on reassignment)—including assignments set **at task creation** and **default assignees** from an applied **task template**; message should include **who assigned** them when `assigned_by` is present.
2. **Slack reminders:** configurable offsets (e.g. 7d, 3d, 1d, 1h before due)—**defaults on**, user can disable or adjust in Settings.
3. **Email:** on **RFP status** change to configured states, send to the **resolved recipient list** (organization defaults ± per-customer rules on the RFP’s customer).

**Platform**

1. **API-first:** versioned HTTP API (REST or RPC-style) for CRUD and queries; Next.js UI is a client; future automation uses same API with service credentials.
2. **Auth:** Sign in with **Google** via Supabase; **reject** sign-in if email domain ≠ `contentstack.com` (see implementation note: enforce at Supabase Auth hook / middleware + RLS).

### 7. Arphie linkage

**Answer for PRD:** Yes, **link at the data level** from day one without requiring Arphie’s API.

- Store optional fields on **RFP**: `arphie_url`, `arphie_external_id` (string).  
- **Phase 1:** manual paste by managers; deep-link opens Arphie in browser.  
- **Phase 2 (future):** if Arphie exposes APIs/webhooks, sync status or metadata via **integration service** behind the same API abstraction—no change to UI contracts if models stay stable.

### 8. Non-functional requirements

- **Security:** Postgres **RLS** on all tenant-scoped tables; service role only for system jobs (email, scheduled reminders). Secrets in env only.  
- **Performance:** indexed queries on `(assignee_id, deadline)`, `(rfp_id, status)`, `(customer_id)`, `(parent_task_id)`, `(rfp_id, parent_task_id)` for trees.  
- **Audit (recommended MVP+):** who changed RFP status and when (simple `rfp_status_history` table).  
- **Accessibility:** labeled forms, logical focus order, contrast, keyboard operability (align with your form a11y rule).  
- **Mobile-first:** responsive layouts; touch targets; progressive enhancement.

### 9. Success metrics (suggested)

- Time to assign a section (task) and notify assignee < 1 minute.  
- % tasks with deadline before RFP deadline (constraint violations = 0).  
- Reduction in “Monday admin bottleneck” incidents (qualitative).  
- Notification delivery success rate (Slack/email logs).

### 10. Risks and mitigations


| Risk                       | Mitigation                                                                                             |
| -------------------------- | ------------------------------------------------------------------------------------------------------ |
| Slack user mapping missing | Onboarding prompt in Settings; optional “notify channel only” fallback using Customer’s Slack channel. |
| Reminder accuracy          | Store due dates in UTC; user timezone in profile; single scheduler (cron) with idempotent sends.       |
| Domain spoofing            | Enforce `@contentstack.com` at token validation + DB user insert.                                      |
| Invalid task trees         | DB/app checks: no cycles in `parent_task_id`; single root per branch; depth ≤ configured max; same `rfp_id` as parent. |


---

## Technical architecture

```mermaid
flowchart LR
  subgraph client [NextjsApp]
    UI[UI_Routes]
    AuthCtx[AuthAdapter]
    Repo[RepositoryInterfaces]
    JobRoutes[Secured_job_entrypoints]
  end
  subgraph scheduling [Schedule_triggers]
    CronImpl[Swappable_cron_driver]
  end
  subgraph supabase [Supabase]
    Auth[SupabaseAuth]
    DB[(Postgres_RLS)]
    Edge[EdgeFunctions_Optional]
  end
  subgraph external [External]
    Google[GoogleOAuth]
    Slack[SlackAPI]
    SMTP[EmailProvider]
  end
  UI --> Repo
  UI --> AuthCtx
  CronImpl -->|HTTP_or_internal| JobRoutes
  JobRoutes --> Repo
  JobRoutes --> Edge
  AuthCtx --> Auth
  Auth --> Google
  Repo --> DB
  Edge --> DB
  Edge --> Slack
  Edge --> SMTP
```



### Stack

- **Next.js** (App Router): UI, server components where helpful, **Route Handlers** or **Server Actions** calling repositories.  
- **Supabase:** Postgres + Auth (Google provider) + optional **Edge Functions** for Slack/email to avoid exposing secrets to the browser.  
- **TypeScript** throughout.

### Abstraction layers

1. **Auth adapter** (`lib/auth/AuthProvider.ts`): `getSession()`, `getUser()`, `signOut()`, `onAuthStateChange()`; implementation `SupabaseAuthProvider`. Swap later by implementing the same interface.
2. **Data layer** (`lib/data/*`): Repository interfaces, e.g. `CustomerRepository`, `RfpRepository`, `TaskRepository`, `UserRepository`, `NotificationPrefsRepository`. **Supabase** implementation uses generated types or Zod-validated rows. UI and API routes depend on **interfaces** only.
3. **Notification ports:** `SlackNotifier`, `EmailNotifier` interfaces; Supabase Edge Functions or server-only modules as implementations.
4. **Scheduler port** (`lib/jobs/Scheduler.ts` or equivalent): defines *how* recurring or delayed work is triggered (e.g. `registerSchedule(name, cronOrInterval, handler)` or “invoke `runDueReminders()`”). Implementations can include **Supabase `pg_cron` + HTTP/Edge target**, **Vercel Cron** (or Launch-compatible cron) hitting a secured route, or a **no-op / manual** driver for local dev. **Reminder and digest logic lives in one place**; only the *wiring* that fires on a cadence is swappable.

### Data model (Postgres)

- `profiles` (`id` uuid PK = `auth.users.id`, `email`, `role` enum, `slack_user_id` nullable, `timezone`, `notification_prefs` jsonb)  
- `customers` (`slack_channel_id` required for Slack routing when using channel posts; optional `slack_channel_name` cache for UI; per-customer RFP email fields as per §6)  
- `rfps` (`customer_id`, `deadline`, `status`, `arphie_url`, `arphie_external_id`, …)  
- `tasks` (`rfp_id`, `parent_task_id` nullable FK self-reference, `deadline`, `status`, `notes`, …); enforce **depth ≤ `org_settings.max_task_nesting_depth`** via trigger and/or transactional checks before insert/update of `parent_task_id`  
- `task_assignees` (`task_id`, `user_id`, **`assigned_by`** nullable FK → `profiles`, **`assigned_at`** timestamptz); unique `(task_id, user_id)`; **`assigned_by`** set to the authenticated user when a Manager/Admin (or assignee with future permission) adds the row; surfaced in UI as **Assigned by**  
- `org_settings` (or equivalent): at minimum **`max_task_nesting_depth`** integer (default **3**, bounds enforced in app/Admin UI)  
- `org_rfp_email_settings` (or equivalent): organization-default emails + which RFP statuses trigger — Admin-managed  
- Optional `notification_log` / `reminder_schedule` for debugging

**RLS highlights:**  

- Members: read tasks where they are assignees; read parent RFP/customer **for those tasks only** (via join policy or security definer view).  
- Managers/Admins: broad read/write on customers/rfps/tasks.  
- Status update policy on `tasks`: `EXISTS (assignee)` OR role in (manager, admin).

### API surface

- `**/api/v1/...`** (REST): customers, rfps, tasks, assignments, me, preferences.  
- Authenticate with **Bearer JWT** (Supabase) for scripts; same repos as UI.  
- Later: **service role** key only on server; automation uses **machine user** or signed tokens.

### Notifications implementation

- **Assignment:** on insert into `task_assignees`, trigger **queue row** or invoke Edge Function → Slack DM or channel post using **Customer’s Slack channel** + mention if `slack_user_id` known.  
- **Reminders:** the **Scheduler** implementation invokes a single secured entry point (e.g. `POST /api/internal/jobs/reminders` with shared secret, or Edge Function) on the chosen cadence; that handler runs idempotent reminder logic (query tasks/RFPs in window, respect user prefs, dedupe via `sent_reminders` or similar). Swap **pg_cron** vs **hosting cron** without changing reminder business logic.  
- **RFP status email:** DB trigger or app-layer on status update → enqueue → send via Resend/SendGrid/SES (abstract `EmailNotifier`).

### Google auth + domain lock

- Enable Google provider in Supabase.  
- After sign-in, **middleware** or **auth callback**: if `email` not ending with `@contentstack.com`, **sign out** and show error.  
- Optionally maintain **allowlist table** for exceptions (future).  
- Mirror check in **RLS** using `auth.jwt() -> email` claim if exposed, or sync email into `profiles` on first login.

### UI direction (Todoist-like)

- **Global nav:** My tasks | All work (privileged) | Customers | Settings | Admin (role-gated).  
- **Dense but calm** typography; clear **chips** for status; **swipe-friendly** rows on mobile.  
- **Grouping** headers for account/RFP; **sticky** sort/filter bar; **nested tasks** shown as **indented rows** or **expandable tree** under the parent (Todoist-style), respecting max depth from org settings.  
- **Obvious CTAs:** Assign, Set deadline, Change status (with permission feedback if disabled).

### Repo layout (when you implement)

- `app/` — routes, layouts, `(dashboard)` groups  
- `lib/auth/`, `lib/data/supabase/`, `lib/data/types/`, `lib/jobs/` (scheduler interface + reminder runner)  
- `supabase/migrations/` — SQL + RLS  
- `.env.example` — `NEXT_PUBLIC_SUPABASE_URL`, keys, Slack, email

### Phased delivery

1. **MVP:** Auth + profiles + roles; customers, RFPs, tasks, assignees; My tasks + Manager full view; basic Slack on assign; domain lock.
2. **Notifications v2:** reminder engine + user prefs; RFP status emails (Admin).
3. **API hardening:** public v1 docs, rate limits, audit log.
4. **Arphie:** optional automation when API known.

---

## Resolved product / architecture decisions

- **Slack channel field:** Persist **`slack_channel_id`** only as the source of truth for API calls. Prefer a **Slack-connected channel picker** (modal, searchable list) for Managers/Admins when workspace integration is configured; otherwise **manual ID** plus user-facing docs for obtaining IDs from Slack.  
- **Email scope:** **Organization defaults** plus **per-customer** recipient rules from the first release (additional recipients and/or customer-only mode so global defaults can be excluded per account).  
- **Job scheduling:** Introduce a **scheduler abstraction** so reminder/digest triggers can use Supabase cron, platform cron (e.g. Vercel/Launch), or local/manual drivers without rewriting core job code.  
- **Assignment provenance:** Each **task assignee** row stores **`assigned_by`** and **`assigned_at`**; **My tasks** surfaces **Assigned by** for the assignee.  
- **Nested tasks:** **Customer → RFP → task (level 1) → subtask (2) → subtask (3)**; maximum depth is **`max_task_nesting_depth`** in **org settings** (default **3**), enforced dynamically—not a compile-time constant.

This document is the canonical PRD for the RFP Task Manager.