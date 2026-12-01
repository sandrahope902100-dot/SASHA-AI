-- Tenant-owned knowledge may be deleted by its owning business.
-- Only platform administration may publish knowledge; tenant-created rows stay drafts.
grant delete on table public.sasha_knowledge_items to authenticated;

create policy sasha_knowledge_business_delete
on public.sasha_knowledge_items
for delete
to authenticated
using (
  exists (
    select 1
    from public.sasha_businesses b
    where b.id = sasha_knowledge_items.business_id
      and b.owner_user_id = (select auth.uid())
  )
  or (select public.is_orbital_founder())
);

create or replace function public.guard_sasha_knowledge_publication()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if not coalesce((select public.is_orbital_founder()), false) then
    if tg_op = 'INSERT' then
      new.is_published := false;
    elsif new.is_published is distinct from old.is_published then
      raise exception 'Knowledge publication can only be changed by platform administration';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$function$;

create trigger sasha_knowledge_publication_guard
before insert or update on public.sasha_knowledge_items
for each row execute function public.guard_sasha_knowledge_publication();
