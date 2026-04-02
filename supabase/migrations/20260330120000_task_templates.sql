-- Task templates: admin-defined hierarchical step definitions applied when creating an RFP.

create type public.task_template_deadline_anchor as enum ('rfp_deadline', 'rfp_created_at');

create table public.task_templates (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index task_templates_name_idx on public.task_templates (lower(name));

create table public.task_template_steps (
  id uuid primary key default gen_random_uuid(),
  template_id uuid not null references public.task_templates (id) on delete cascade,
  parent_step_id uuid references public.task_template_steps (id) on delete cascade,
  sort_order integer not null default 0,
  title text not null,
  notes text,
  deadline_anchor public.task_template_deadline_anchor not null default 'rfp_deadline',
  offset_days integer not null default 0,
  constraint task_template_steps_parent_distinct check (parent_step_id is distinct from id)
);

create index task_template_steps_template_id_idx on public.task_template_steps (template_id);
create index task_template_steps_parent_idx on public.task_template_steps (parent_step_id);

create table public.task_template_step_assignees (
  step_id uuid not null references public.task_template_steps (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  primary key (step_id, user_id)
);

create trigger task_templates_touch
  before update on public.task_templates
  for each row execute function public.touch_updated_at();

-- Parent row must belong to the same template (when set)
create or replace function public.enforce_template_step_parent_same_template()
returns trigger
language plpgsql
as $$
declare
  p_template uuid;
begin
  if new.parent_step_id is null then
    return new;
  end if;
  select template_id into p_template from public.task_template_steps where id = new.parent_step_id;
  if p_template is null or p_template <> new.template_id then
    raise exception 'Template step parent must belong to the same template';
  end if;
  return new;
end;
$$;

create trigger task_template_steps_parent_guard
  before insert or update of parent_step_id, template_id on public.task_template_steps
  for each row execute function public.enforce_template_step_parent_same_template();

alter table public.task_templates enable row level security;
alter table public.task_template_steps enable row level security;
alter table public.task_template_step_assignees enable row level security;

-- Privileged read; admin-only write
create policy task_templates_select_privileged
  on public.task_templates for select to authenticated
  using (public.is_privileged());

create policy task_templates_write_admin
  on public.task_templates for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy task_template_steps_select_privileged
  on public.task_template_steps for select to authenticated
  using (public.is_privileged());

create policy task_template_steps_write_admin
  on public.task_template_steps for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

create policy task_template_step_assignees_select_privileged
  on public.task_template_step_assignees for select to authenticated
  using (public.is_privileged());

create policy task_template_step_assignees_write_admin
  on public.task_template_step_assignees for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- Apply template: create tasks + assignees in one transaction; returns rows for Slack notifications.
create or replace function public.apply_task_template(p_rfp_id uuid, p_template_id uuid)
returns table (created_task_id uuid, assignee_user_id uuid)
language plpgsql
security definer
set search_path = public
as $$
declare
  r_deadline timestamptz;
  r_created timestamptz;
  max_d integer;
  step_count integer;
  ordered_count integer;
  max_layer integer;
  rec record;
  new_task_id uuid;
  parent_task uuid;
  anchor_ts timestamptz;
  due_ts timestamptz;
  map_steps uuid[] := array[]::uuid[];
  map_tasks uuid[] := array[]::uuid[];
  i int;
begin
  if not public.is_privileged() then
    raise exception 'Forbidden';
  end if;

  select deadline, created_at into r_deadline, r_created
  from public.rfps where id = p_rfp_id;
  if r_deadline is null then
    raise exception 'RFP not found';
  end if;

  select max_task_nesting_depth into max_d from public.org_settings where id = 1;
  if max_d is null then
    max_d := 3;
  end if;

  select count(*)::integer into step_count from public.task_template_steps where template_id = p_template_id;
  if step_count = 0 then
    raise exception 'Template has no steps';
  end if;

  with recursive tr as (
    select s.id, s.parent_step_id, s.sort_order, s.title, s.notes, s.deadline_anchor, s.offset_days, 0 as layer
    from public.task_template_steps s
    where s.template_id = p_template_id and s.parent_step_id is null
    union all
    select s.id, s.parent_step_id, s.sort_order, s.title, s.notes, s.deadline_anchor, s.offset_days, tr.layer + 1
    from public.task_template_steps s
    join tr on s.parent_step_id = tr.id
    where s.template_id = p_template_id
  ),
  counted as (select count(*)::integer as c from tr),
  mx as (select coalesce(max(layer), 0) as m from tr)
  select counted.c, mx.m into ordered_count, max_layer from counted cross join mx;

  if ordered_count <> step_count then
    raise exception 'Invalid template: cycle, orphan, or disconnected steps';
  end if;

  if max_layer + 1 > max_d then
    raise exception 'Template nesting exceeds org max depth (%)', max_d;
  end if;

  for rec in
    with recursive tr as (
      select s.id, s.parent_step_id, s.sort_order, s.title, s.notes, s.deadline_anchor, s.offset_days, 0 as layer
      from public.task_template_steps s
      where s.template_id = p_template_id and s.parent_step_id is null
      union all
      select s.id, s.parent_step_id, s.sort_order, s.title, s.notes, s.deadline_anchor, s.offset_days, tr.layer + 1
      from public.task_template_steps s
      join tr on s.parent_step_id = tr.id
      where s.template_id = p_template_id
    )
    select * from tr order by layer, sort_order, id
  loop
    parent_task := null;
    if rec.parent_step_id is not null then
      for i in 1 .. coalesce(array_length(map_steps, 1), 0) loop
        if map_steps[i] = rec.parent_step_id then
          parent_task := map_tasks[i];
          exit;
        end if;
      end loop;
      if parent_task is null then
        raise exception 'Internal: parent task mapping missing';
      end if;
    end if;

    if rec.deadline_anchor = 'rfp_deadline' then
      anchor_ts := r_deadline;
    else
      anchor_ts := r_created;
    end if;

    due_ts := anchor_ts + make_interval(days => rec.offset_days);
    if due_ts > r_deadline then
      due_ts := r_deadline;
    end if;

    insert into public.tasks (rfp_id, parent_task_id, title, deadline, notes, status)
    values (p_rfp_id, parent_task, rec.title, due_ts, rec.notes, 'todo')
    returning id into new_task_id;

    map_steps := map_steps || rec.id;
    map_tasks := map_tasks || new_task_id;

    insert into public.task_assignees (task_id, user_id, assigned_by)
    select new_task_id, a.user_id, auth.uid()
    from public.task_template_step_assignees a
    where a.step_id = rec.id;

    return query
    select new_task_id, a.user_id
    from public.task_template_step_assignees a
    where a.step_id = rec.id;
  end loop;
end;
$$;

comment on function public.apply_task_template(uuid, uuid) is
  'Creates tasks under p_rfp_id from p_template_id; returns (task_id, assignee_user_id) for notifications. Caller must be privileged.';

grant execute on function public.apply_task_template(uuid, uuid) to authenticated;
