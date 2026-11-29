-- Harden tenant authorization helpers: keep privileged functions outside the exposed API schema.
-- Apply only through the isolated branch's CI database until separately reviewed.

create schema if not exists private;
revoke all on schema private from public;
revoke all on schema private from anon;
grant usage on schema private to authenticated;

create or replace function private.is_business_member(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.business_memberships m
    where m.business_id = target_business_id
      and m.user_id = auth.uid()
      and m.status = 'active'
  );
$$;

create or replace function private.is_business_admin(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null and exists (
    select 1
    from public.business_memberships m
    where m.business_id = target_business_id
      and m.user_id = auth.uid()
      and m.status = 'active'
      and m.role in ('owner','admin')
  );
$$;

create or replace function private.add_business_owner_membership()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.business_memberships (business_id, user_id, role, status)
  values (new.id, new.owner_id, 'owner', 'active');
  return new;
end;
$$;

revoke all on function private.is_business_member(uuid) from public, anon;
revoke all on function private.is_business_admin(uuid) from public, anon;
revoke all on function private.add_business_owner_membership() from public, anon, authenticated;
grant execute on function private.is_business_member(uuid) to authenticated;
grant execute on function private.is_business_admin(uuid) to authenticated;

drop trigger if exists businesses_add_owner_membership on public.businesses;
create trigger businesses_add_owner_membership
after insert on public.businesses
for each row execute function private.add_business_owner_membership();

drop policy if exists businesses_read_member on public.businesses;
create policy businesses_read_member on public.businesses
for select to authenticated
using (owner_id = (select auth.uid()) or private.is_business_member(id));

drop policy if exists memberships_read_self_or_admin on public.business_memberships;
create policy memberships_read_self_or_admin on public.business_memberships
for select to authenticated
using (user_id = (select auth.uid()) or private.is_business_admin(business_id));

drop policy if exists memberships_add_by_admin on public.business_memberships;
create policy memberships_add_by_admin on public.business_memberships
for insert to authenticated
with check (
  private.is_business_admin(business_id)
  and role in ('admin','member')
);

drop policy if exists memberships_update_by_admin on public.business_memberships;
create policy memberships_update_by_admin on public.business_memberships
for update to authenticated
using (
  private.is_business_admin(business_id)
  and user_id <> (select b.owner_id from public.businesses b where b.id = business_id)
)
with check (
  private.is_business_admin(business_id)
  and role in ('admin','member')
  and user_id <> (select b.owner_id from public.businesses b where b.id = business_id)
);

drop policy if exists memberships_remove_by_admin on public.business_memberships;
create policy memberships_remove_by_admin on public.business_memberships
for delete to authenticated
using (
  private.is_business_admin(business_id)
  and user_id <> (select b.owner_id from public.businesses b where b.id = business_id)
);

drop policy if exists profiles_read_member on public.business_profiles;
create policy profiles_read_member on public.business_profiles
for select to authenticated
using (private.is_business_member(business_id));

drop policy if exists profiles_manage_admin on public.business_profiles;
create policy profiles_manage_admin on public.business_profiles
for all to authenticated
using (private.is_business_admin(business_id))
with check (private.is_business_admin(business_id));

drop policy if exists knowledge_read_member on public.knowledge_documents;
create policy knowledge_read_member on public.knowledge_documents
for select to authenticated
using (private.is_business_member(business_id));

drop policy if exists knowledge_manage_admin on public.knowledge_documents;
create policy knowledge_manage_admin on public.knowledge_documents
for all to authenticated
using (private.is_business_admin(business_id))
with check (private.is_business_admin(business_id));

-- Remove the old callable helpers from the exposed public schema.
drop function if exists public.is_business_member(uuid);
drop function if exists public.is_business_admin(uuid);
drop function if exists public.add_business_owner_membership();
