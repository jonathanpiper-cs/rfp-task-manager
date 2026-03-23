-- Allow the first user to become admin without SQL (self-promotion only when no admin exists yet).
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
