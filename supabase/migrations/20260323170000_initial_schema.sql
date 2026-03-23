-- RFP Task Manager — initial schema, RLS, triggers
-- Run via Supabase CLI or SQL editor

-- Extensions
create extension if not exists "pgcrypto";

-- Enums
create type public.user_role as enum ('member', 'manager', 'admin');
create type public.rfp_status as enum ('draft', 'in_progress', 'submitted', 'completed', 'archived');
create type public.task_status as enum ('todo', 'in_progress', 'completed', 'cancelled');

-- Profiles (1:1 auth.users)
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text not null,
  full_name text,
  role public.user_role not null default 'member',
  slack_user_id text,
  timezone text not null default 'UTC',
  notification_prefs jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint profiles_email_domain check (lower(split_part(email, '@', 2)) = 'contentstack.com')
);

create index profiles_email_idx on public.profiles (lower(email));

-- Org singletons
create table public.org_settings (
  id integer primary key default 1 check (id = 1),
  max_task_nesting_depth integer not null default 3 check (max_task_nesting_depth between 1 and 5),
  updated_at timestamptz not null default now()
);

insert into public.org_settings (id) values (1);

create table public.org_rfp_email_settings (
  id integer primary key default 1 check (id = 1),
  default_emails text[] not null default '{}',
  trigger_statuses public.rfp_status[] not null default array['completed']::public.rfp_status[],
  updated_at timestamptz not null default now()
);

insert into public.org_rfp_email_settings (id) values (1);

-- Customers
create table public.customers (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  slack_channel_id text,
  slack_channel_name text,
  rfp_email_recipients text[] not null default '{}',
  rfp_email_exclude_org_defaults boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- RFPs
create table public.rfps (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customers (id) on delete cascade,
  title text not null,
  deadline timestamptz not null,
  status public.rfp_status not null default 'draft',
  arphie_url text,
  arphie_external_id text,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index rfps_customer_id_idx on public.rfps (customer_id);
create index rfps_deadline_idx on public.rfps (deadline);

-- Tasks (tree under RFP)
create table public.tasks (
  id uuid primary key default gen_random_uuid(),
  rfp_id uuid not null references public.rfps (id) on delete cascade,
  parent_task_id uuid references public.tasks (id) on delete cascade,
  title text not null,
  deadline timestamptz not null,
  status public.task_status not null default 'todo',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index tasks_rfp_id_idx on public.tasks (rfp_id);
create index tasks_parent_task_id_idx on public.tasks (parent_task_id);
create index tasks_rfp_parent_idx on public.tasks (rfp_id, parent_task_id);

-- Assignees with provenance
create table public.task_assignees (
  task_id uuid not null references public.tasks (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  assigned_by uuid references public.profiles (id) on delete set null,
  assigned_at timestamptz not null default now(),
  primary key (task_id, user_id)
);

create index task_assignees_user_id_idx on public.task_assignees (user_id);

-- RFP status audit
create table public.rfp_status_history (
  id uuid primary key default gen_random_uuid(),
  rfp_id uuid not null references public.rfps (id) on delete cascade,
  old_status public.rfp_status,
  new_status public.rfp_status not null,
  changed_by uuid references public.profiles (id) on delete set null,
  changed_at timestamptz not null default now()
);

create index rfp_status_history_rfp_id_idx on public.rfp_status_history (rfp_id);

-- ---------- Helper functions (security definer) ----------
create or replace function public.is_privileged()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = auth.uid()
      and p.role in ('manager', 'admin')
  );
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'admin'
  );
$$;

-- Depth of existing task: root = 1
create or replace function public.task_depth_from_root(p_task_id uuid)
returns integer
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  p_parent uuid;
begin
  if p_task_id is null then
    return 0;
  end if;
  select t.parent_task_id into p_parent
  from public.tasks t
  where t.id = p_task_id;
  if not found then
    return 0;
  end if;
  if p_parent is null then
    return 1;
  end if;
  return 1 + public.task_depth_from_root(p_parent);
end;
$$;

create or replace function public.is_descendant_of(p_ancestor uuid, p_descendant uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  cur uuid := p_descendant;
  p uuid;
begin
  if p_ancestor is null or p_descendant is null then
    return false;
  end if;
  while cur is not null loop
    if cur = p_ancestor then
      return true;
    end if;
    select parent_task_id into p from public.tasks where id = cur;
    exit when p is null;
    cur := p;
  end loop;
  return false;
end;
$$;

-- Used in RLS: avoids recursion between tasks_select and task_assignees_select
create or replace function public.user_has_assignment_on_rfp(p_rfp_id uuid, p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.task_assignees ta
    inner join public.tasks t on t.id = ta.task_id
    where ta.user_id = p_user_id
      and t.rfp_id = p_rfp_id
  );
$$;

-- Auth: create profile; fail signup if wrong domain
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.email is null or lower(split_part(new.email, '@', 2)) <> 'contentstack.com' then
    raise exception 'Sign-in restricted to @contentstack.com addresses';
  end if;
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name')
  );
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Task: deadline <= RFP deadline
create or replace function public.enforce_task_deadline_vs_rfp()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  r_deadline timestamptz;
begin
  select r.deadline into r_deadline from public.rfps r where r.id = new.rfp_id;
  if r_deadline is null then
    raise exception 'RFP not found';
  end if;
  if new.deadline > r_deadline then
    raise exception 'Task deadline must be on or before RFP deadline';
  end if;
  return new;
end;
$$;

create trigger tasks_deadline_check
  before insert or update of deadline, rfp_id on public.tasks
  for each row execute function public.enforce_task_deadline_vs_rfp();

-- Task tree: same RFP as parent, depth limit, no cycles on update
create or replace function public.enforce_task_tree()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  max_d integer;
  parent_rfp uuid;
  new_depth integer;
begin
  select max_task_nesting_depth into max_d from public.org_settings where id = 1;

  if new.parent_task_id is not null then
    select t.rfp_id into parent_rfp from public.tasks t where t.id = new.parent_task_id;
    if not found then
      raise exception 'Parent task not found';
    end if;
    if parent_rfp <> new.rfp_id then
      raise exception 'Parent task must belong to the same RFP';
    end if;
  end if;

  if tg_op = 'UPDATE' and new.parent_task_id is not null and new.parent_task_id = new.id then
    raise exception 'Task cannot be its own parent';
  end if;

  if tg_op = 'UPDATE' and new.parent_task_id is not null
     and public.is_descendant_of(new.id, new.parent_task_id) then
    raise exception 'Invalid parent: would create a cycle';
  end if;

  if new.parent_task_id is null then
    new_depth := 1;
  else
    new_depth := public.task_depth_from_root(new.parent_task_id) + 1;
  end if;

  if new_depth > max_d then
    raise exception 'Task nesting exceeds org max depth (%)', max_d;
  end if;

  return new;
end;
$$;

create trigger tasks_tree_check
  before insert or update of parent_task_id, rfp_id on public.tasks
  for each row execute function public.enforce_task_tree();

-- Assignees: only status change unless privileged
create or replace function public.enforce_task_update_columns()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  privileged boolean := public.is_privileged();
  is_assignee boolean;
begin
  if privileged then
    return new;
  end if;

  select exists (
    select 1 from public.task_assignees ta
    where ta.task_id = new.id and ta.user_id = auth.uid()
  ) into is_assignee;

  if not is_assignee then
    raise exception 'Not allowed to update this task';
  end if;

  if old.title is distinct from new.title
     or old.notes is distinct from new.notes
     or old.deadline is distinct from new.deadline
     or old.rfp_id is distinct from new.rfp_id
     or old.parent_task_id is distinct from new.parent_task_id then
    raise exception 'Assignees may only update task status';
  end if;

  return new;
end;
$$;

create trigger tasks_assignee_column_guard
  before update on public.tasks
  for each row execute function public.enforce_task_update_columns();

-- RFP status history
create or replace function public.log_rfp_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and old.status is distinct from new.status then
    insert into public.rfp_status_history (rfp_id, old_status, new_status, changed_by)
    values (new.id, old.status, new.status, auth.uid());
  end if;
  return new;
end;
$$;

create trigger rfps_status_history
  after update on public.rfps
  for each row execute function public.log_rfp_status_change();

-- updated_at touch
create or replace function public.touch_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.prevent_profile_role_escalation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.role is distinct from old.role then
    if public.is_admin() then
      return new;
    end if;
    -- Bootstrap: first admin when no other profile is admin yet (self-promotion only).
    if
      new.role = 'admin'::public.user_role
      and old.role <> 'admin'::public.user_role
      and new.id = auth.uid()
      and not exists (
        select 1 from public.profiles p
        where p.role = 'admin' and p.id <> new.id
      )
    then
      return new;
    end if;
    raise exception 'Only admins can change user roles';
  end if;
  return new;
end;
$$;

create trigger profiles_role_guard
  before update on public.profiles
  for each row execute function public.prevent_profile_role_escalation();

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();
create trigger customers_touch before update on public.customers
  for each row execute function public.touch_updated_at();
create trigger rfps_touch before update on public.rfps
  for each row execute function public.touch_updated_at();
create trigger tasks_touch before update on public.tasks
  for each row execute function public.touch_updated_at();

-- ---------- RLS ----------
alter table public.profiles enable row level security;
alter table public.org_settings enable row level security;
alter table public.org_rfp_email_settings enable row level security;
alter table public.customers enable row level security;
alter table public.rfps enable row level security;
alter table public.tasks enable row level security;
alter table public.task_assignees enable row level security;
alter table public.rfp_status_history enable row level security;

-- profiles
create policy profiles_select_authenticated
  on public.profiles for select
  to authenticated
  using (true);

create policy profiles_update_self_or_admin
  on public.profiles for update
  to authenticated
  using (id = auth.uid() or public.is_admin())
  with check (true);

-- org settings: read all auth; write admin
create policy org_settings_select
  on public.org_settings for select to authenticated using (true);
create policy org_settings_update_admin
  on public.org_settings for update to authenticated
  using (public.is_admin()) with check (max_task_nesting_depth between 1 and 5);

create policy org_email_select
  on public.org_rfp_email_settings for select to authenticated using (true);
create policy org_email_update_admin
  on public.org_rfp_email_settings for update to authenticated
  using (public.is_admin()) with check (true);

-- Member can see customer if they have any assignment under that customer
create policy customers_select
  on public.customers for select
  to authenticated
  using (
    public.is_privileged()
    or exists (
      select 1
      from public.rfps r
      join public.tasks t on t.rfp_id = r.id
      where r.customer_id = customers.id
        and public.user_has_assignment_on_rfp(r.id, auth.uid())
    )
  );

create policy customers_write_privileged
  on public.customers for all
  to authenticated
  using (public.is_privileged())
  with check (public.is_privileged());

-- RFPs
create policy rfps_select
  on public.rfps for select
  to authenticated
  using (
    public.is_privileged()
    or public.user_has_assignment_on_rfp(rfps.id, auth.uid())
  );

create policy rfps_write_privileged
  on public.rfps for all
  to authenticated
  using (public.is_privileged())
  with check (public.is_privileged());

-- Tasks: privileged all; members see tasks on RFPs where they have any assignment
create policy tasks_select
  on public.tasks for select
  to authenticated
  using (
    public.is_privileged()
    or public.user_has_assignment_on_rfp(tasks.rfp_id, auth.uid())
  );

create policy tasks_insert_privileged
  on public.tasks for insert
  to authenticated
  with check (public.is_privileged());

create policy tasks_update
  on public.tasks for update
  to authenticated
  using (
    public.is_privileged()
    or exists (
      select 1 from public.task_assignees ta
      where ta.task_id = tasks.id and ta.user_id = auth.uid()
    )
  )
  with check (
    public.is_privileged()
    or exists (
      select 1 from public.task_assignees ta
      where ta.task_id = tasks.id and ta.user_id = auth.uid()
    )
  );

create policy tasks_delete_privileged
  on public.tasks for delete
  to authenticated
  using (public.is_privileged());

-- task_assignees (must not call tasks_select in a way that re-enters task_assignees RLS)
create policy task_assignees_select
  on public.task_assignees for select
  to authenticated
  using (
    public.is_privileged()
    or task_assignees.user_id = auth.uid()
    or exists (
      select 1
      from public.tasks t
      where t.id = task_assignees.task_id
        and public.user_has_assignment_on_rfp(t.rfp_id, auth.uid())
    )
  );

create policy task_assignees_write_privileged
  on public.task_assignees for insert
  to authenticated
  with check (public.is_privileged());

create policy task_assignees_delete_privileged
  on public.task_assignees for delete
  to authenticated
  using (public.is_privileged());

-- history: privileged read
create policy rfp_status_history_select
  on public.rfp_status_history for select
  to authenticated
  using (public.is_privileged());
