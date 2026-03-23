-- Fix: infinite recursion between tasks_select and task_assignees_select
-- (task_assignees policy queried tasks; tasks policy queried task_assignees.)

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

drop policy if exists customers_select on public.customers;
drop policy if exists rfps_select on public.rfps;
drop policy if exists tasks_select on public.tasks;
drop policy if exists task_assignees_select on public.task_assignees;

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

create policy rfps_select
  on public.rfps for select
  to authenticated
  using (
    public.is_privileged()
    or public.user_has_assignment_on_rfp(rfps.id, auth.uid())
  );

create policy tasks_select
  on public.tasks for select
  to authenticated
  using (
    public.is_privileged()
    or public.user_has_assignment_on_rfp(tasks.rfp_id, auth.uid())
  );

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
