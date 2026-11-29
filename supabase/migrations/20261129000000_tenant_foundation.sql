-- Tenant-isolation foundation for Sasha AI.
-- Apply only to an isolated Supabase/Postgres test database first.
-- This migration intentionally does not create auth.users or auth.uid(); Supabase provides them.

create extension if not exists pgcrypto;

create table if not exists public.businesses (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(trim(name)) between 1 and 160),
  owner_id uuid not null references auth.users(id) on delete restrict,
  status text not null default 'pending' check (status in ('pending','active','suspended')),
  created_at timestamptz not null default now()
);

create table if not exists public.business_memberships (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner','admin','member')),
  status text not null default 'active' check (status in ('invited','active','suspended')),
  created_at timestamptz not null default now(),
  unique (business_id, user_id)
);

create table if not exists public.business_profiles (
  business_id uuid primary key references public.businesses(id) on delete cascade,
  profile jsonb not null default '{}'::jsonb,
  approved_at timestamptz,
  updated_at timestamptz not null default now(),
  check (jsonb_typeof(profile) = 'object')
);

create table if not exists public.knowledge_documents (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  title text not null check (char_length(trim(title)) between 1 and 200),
  content text not null check (char_length(content) between 1 and 20000),
  approved boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists business_memberships_user_business_idx
  on public.business_memberships(user_id, business_id) where status = 'active';
create index if not exists knowledge_documents_business_approved_idx
  on public.knowledge_documents(business_id, approved);

create or replace function public.is_business_member(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_memberships m
    where m.business_id = target_business_id
      and m.user_id = auth.uid()
      and m.status = 'active'
  );
$$;

create or replace function public.is_business_admin(target_business_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.business_memberships m
    where m.business_id = target_business_id
      and m.user_id = auth.uid()
      and m.status = 'active'
      and m.role in ('owner','admin')
  );
$$;

create or replace function public.add_business_owner_membership()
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

drop trigger if exists businesses_add_owner_membership on public.businesses;
create trigger businesses_add_owner_membership
after insert on public.businesses
for each row execute function public.add_business_owner_membership();

alter table public.businesses enable row level security;
alter table public.business_memberships enable row level security;
alter table public.business_profiles enable row level security;
alter table public.knowledge_documents enable row level security;

drop policy if exists businesses_read_member on public.businesses;
create policy businesses_read_member on public.businesses
for select to authenticated
using (owner_id = auth.uid() or public.is_business_member(id));

drop policy if exists businesses_create_self on public.businesses;
create policy businesses_create_self on public.businesses
for insert to authenticated
with check (owner_id = auth.uid() and status = 'pending');

drop policy if exists businesses_update_owner on public.businesses;
create policy businesses_update_owner on public.businesses
for update to authenticated
using (owner_id = auth.uid())
with check (owner_id = auth.uid());

drop policy if exists businesses_delete_owner on public.businesses;
create policy businesses_delete_owner on public.businesses
for delete to authenticated
using (owner_id = auth.uid());

drop policy if exists memberships_read_self_or_admin on public.business_memberships;
create policy memberships_read_self_or_admin on public.business_memberships
for select to authenticated
using (user_id = auth.uid() or public.is_business_admin(business_id));

drop policy if exists memberships_add_by_admin on public.business_memberships;
create policy memberships_add_by_admin on public.business_memberships
for insert to authenticated
with check (
  public.is_business_admin(business_id)
  and role in ('admin','member')
);

drop policy if exists memberships_update_by_admin on public.business_memberships;
create policy memberships_update_by_admin on public.business_memberships
for update to authenticated
using (
  public.is_business_admin(business_id)
  and user_id <> (select b.owner_id from public.businesses b where b.id = business_id)
)
with check (
  public.is_business_admin(business_id)
  and role in ('admin','member')
  and user_id <> (select b.owner_id from public.businesses b where b.id = business_id)
);

drop policy if exists memberships_remove_by_admin on public.business_memberships;
create policy memberships_remove_by_admin on public.business_memberships
for delete to authenticated
using (
  public.is_business_admin(business_id)
  and user_id <> (select b.owner_id from public.businesses b where b.id = business_id)
);

drop policy if exists profiles_read_member on public.business_profiles;
create policy profiles_read_member on public.business_profiles
for select to authenticated
using (public.is_business_member(business_id));

drop policy if exists profiles_manage_admin on public.business_profiles;
create policy profiles_manage_admin on public.business_profiles
for all to authenticated
using (public.is_business_admin(business_id))
with check (public.is_business_admin(business_id));

drop policy if exists knowledge_read_member on public.knowledge_documents;
create policy knowledge_read_member on public.knowledge_documents
for select to authenticated
using (public.is_business_member(business_id));

drop policy if exists knowledge_manage_admin on public.knowledge_documents;
create policy knowledge_manage_admin on public.knowledge_documents
for all to authenticated
using (public.is_business_admin(business_id))
with check (public.is_business_admin(business_id));

grant usage on schema public to authenticated;
grant select, insert, delete on public.businesses to authenticated;
revoke update on public.businesses from authenticated;
grant update (name) on public.businesses to authenticated;
grant select, insert, update, delete on
  public.business_memberships,
  public.business_profiles,
  public.knowledge_documents
to authenticated;
grant execute on function public.is_business_member(uuid) to authenticated;
grant execute on function public.is_business_admin(uuid) to authenticated;
