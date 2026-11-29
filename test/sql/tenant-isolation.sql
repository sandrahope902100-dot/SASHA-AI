\set ON_ERROR_STOP on
insert into auth.users(id) values
('00000000-0000-0000-0000-000000000001'),
('00000000-0000-0000-0000-000000000002');

-- Verify privileged helper functions are private and not callable by anonymous clients.
do $test$
begin
  if has_schema_privilege('anon', 'private', 'USAGE') then
    raise exception 'FAIL: anon can use the private schema';
  end if;
  if not has_schema_privilege('authenticated', 'private', 'USAGE') then
    raise exception 'FAIL: authenticated role cannot use private schema';
  end if;
  if has_function_privilege('anon', 'private.is_business_member(uuid)', 'EXECUTE') then
    raise exception 'FAIL: anon can execute the membership helper';
  end if;
  if has_function_privilege('anon', 'private.is_business_admin(uuid)', 'EXECUTE') then
    raise exception 'FAIL: anon can execute the admin helper';
  end if;
  if not has_function_privilege('authenticated', 'private.is_business_member(uuid)', 'EXECUTE') then
    raise exception 'FAIL: authenticated role cannot execute the membership helper';
  end if;
  if to_regprocedure('public.is_business_member(uuid)') is not null then
    raise exception 'FAIL: old public membership helper still exists';
  end if;
end $test$;

-- Seed two independent businesses as the database owner.
insert into public.businesses(id,name,owner_id,status) values
('10000000-0000-0000-0000-000000000001','Dummy Roofing','00000000-0000-0000-0000-000000000001','active'),
('20000000-0000-0000-0000-000000000002','Dummy Salon','00000000-0000-0000-0000-000000000002','active');

insert into public.business_profiles(business_id,profile,approved_at) values
('10000000-0000-0000-0000-000000000001','{"name":"Dummy Roofing","serviceArea":"Test Area A"}',now()),
('20000000-0000-0000-0000-000000000002','{"name":"Dummy Salon","serviceArea":"Test Area B"}',now());

insert into public.knowledge_documents(business_id,title,content,approved) values
('10000000-0000-0000-0000-000000000001','Roofing FAQ','Roofing-only dummy knowledge',true),
('20000000-0000-0000-0000-000000000002','Salon FAQ','Salon-only dummy knowledge',true);

-- Verify owners cannot mutate membership or self-approve profiles/knowledge.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $test$
begin
  if has_table_privilege('authenticated','public.business_memberships','INSERT') then
    raise exception 'FAIL: authenticated users can directly insert memberships';
  end if;
  if has_table_privilege('authenticated','public.business_memberships','UPDATE') then
    raise exception 'FAIL: authenticated users can directly update memberships';
  end if;
  if has_column_privilege('authenticated','public.business_profiles','approved_at','UPDATE') then
    raise exception 'FAIL: business owners can update profile approval timestamps';
  end if;
  if has_column_privilege('authenticated','public.business_profiles','approved_at','INSERT') then
    raise exception 'FAIL: business owners can set profile approval timestamps';
  end if;
  if has_column_privilege('authenticated','public.knowledge_documents','approved','UPDATE') then
    raise exception 'FAIL: business owners can approve their own knowledge documents';
  end if;
  if has_column_privilege('authenticated','public.knowledge_documents','approved','INSERT') then
    raise exception 'FAIL: business owners can create pre-approved knowledge documents';
  end if;
  begin
    insert into public.business_memberships(business_id,user_id,role,status)
    values ('10000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002','member','active');
    raise exception 'FAIL: direct membership insertion unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.business_profiles set approved_at = now()
    where business_id = '10000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: direct profile approval unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.knowledge_documents set approved = true
    where business_id = '10000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: direct knowledge approval unexpectedly succeeded';
  exception when insufficient_privilege then null;
  end;
  update public.business_profiles
  set profile = jsonb_set(profile, '{testEdited}', 'true'::jsonb)
  where business_id = '10000000-0000-0000-0000-000000000001';
  update public.knowledge_documents
  set title = 'Roofing FAQ updated'
  where business_id = '10000000-0000-0000-0000-000000000001';
end $test$;
rollback;

-- Verify self-service registration cannot self-approve and owner membership is automatic.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $test$
declare new_business_id uuid; current_status text; owner_memberships integer;
begin
  insert into public.businesses(name,owner_id)
  values ('Pending Test Business', auth.uid())
  returning id into new_business_id;
  select status into current_status from public.businesses where id = new_business_id;
  if current_status <> 'pending' then raise exception 'FAIL: new business was not pending approval'; end if;
  select count(*) into owner_memberships from public.business_memberships
  where business_id = new_business_id and user_id = auth.uid() and role = 'owner' and status = 'active';
  if owner_memberships <> 1 then raise exception 'FAIL: owner membership trigger did not create exactly one owner membership'; end if;
  begin
    insert into public.businesses(name,owner_id,status) values ('Self Approved Business', auth.uid(), 'active');
    raise exception 'FAIL: business owner self-activated a new account';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.businesses set status = 'suspended' where id = '10000000-0000-0000-0000-000000000001';
    raise exception 'FAIL: business owner changed approval status directly';
  exception when insufficient_privilege then null;
  end;
end $test$;
rollback;

-- Verify roofing owner sees only roofing tenant rows and cannot read salon records.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000001',true);
do $$
declare n integer;
begin
  select count(*) into n from public.businesses;
  if n <> 1 then raise exception 'FAIL: roofing user sees % businesses, expected 1', n; end if;
  select count(*) into n from public.business_profiles;
  if n <> 1 then raise exception 'FAIL: roofing user sees % profiles, expected 1', n; end if;
  select count(*) into n from public.knowledge_documents;
  if n <> 1 then raise exception 'FAIL: roofing user sees % knowledge docs, expected 1', n; end if;
  if exists(select 1 from public.knowledge_documents where content = 'Salon-only dummy knowledge') then
    raise exception 'FAIL: roofing user read salon knowledge';
  end if;
end $$;

-- Cross-tenant write attempt must be rejected by row-level security.
do $$
begin
  begin
    insert into public.knowledge_documents(business_id,title,content)
    values ('20000000-0000-0000-0000-000000000002','Unauthorized','Cross-tenant write');
    raise exception 'FAIL: cross-tenant insert unexpectedly succeeded';
  exception when insufficient_privilege then
    null;
  end;
end $$;
rollback;

-- Verify salon owner sees only salon tenant rows.
begin;
set local role authenticated;
select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-000000000002',true);
do $$
declare n integer;
begin
  select count(*) into n from public.businesses;
  if n <> 1 then raise exception 'FAIL: salon user sees % businesses, expected 1', n; end if;
  select count(*) into n from public.business_profiles;
  if n <> 1 then raise exception 'FAIL: salon user sees % profiles, expected 1', n; end if;
  select count(*) into n from public.knowledge_documents;
  if n <> 1 then raise exception 'FAIL: salon user sees % knowledge docs, expected 1', n; end if;
  if exists(select 1 from public.knowledge_documents where content = 'Roofing-only dummy knowledge') then
    raise exception 'FAIL: salon user read roofing knowledge';
  end if;
end $$;
rollback;

\echo 'PASS: two-tenant read isolation and cross-tenant write rejection'
