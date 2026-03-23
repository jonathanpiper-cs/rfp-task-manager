-- Profiles missing for users who signed up BEFORE on_auth_user_created existed, or if the trigger failed once.
-- Safe to run multiple times.

-- 1) Backfill from auth.users (run as postgres / dashboard SQL editor)
insert into public.profiles (id, email, full_name, role)
select
  u.id,
  u.email,
  coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'),
  'member'::public.user_role
from auth.users u
where
  not exists (select 1 from public.profiles p where p.id = u.id)
  and u.email is not null
  and lower(split_part(u.email, '@', 2)) = 'contentstack.com'
on conflict (id) do nothing;

-- 2) Let a signed-in user create their own row if still missing (no service role needed)
create or replace function public.ensure_my_profile()
returns void
language plpgsql
security definer
set search_path = public, auth
as $$
begin
  insert into public.profiles (id, email, full_name, role)
  select
    u.id,
    u.email,
    coalesce(u.raw_user_meta_data ->> 'full_name', u.raw_user_meta_data ->> 'name'),
    'member'::public.user_role
  from auth.users u
  where
    u.id = auth.uid()
    and not exists (select 1 from public.profiles p where p.id = u.id)
    and u.email is not null
    and lower(split_part(u.email, '@', 2)) = 'contentstack.com'
  on conflict (id) do nothing;
end;
$$;

grant execute on function public.ensure_my_profile() to authenticated;

comment on function public.ensure_my_profile() is
  'Creates public.profiles row for auth.uid() if missing (@contentstack.com only). Used when user existed before handle_new_user trigger.';
