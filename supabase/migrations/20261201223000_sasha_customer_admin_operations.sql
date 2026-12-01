-- Extend Sasha customer operations without weakening existing tenant isolation.
alter table public.sasha_businesses
  add column if not exists owner_email text,
  add column if not exists package_name text,
  add column if not exists package_price numeric(12,2),
  add column if not exists package_currency text,
  add column if not exists billing_cycle text,
  add column if not exists payment_status text not null default 'not_set',
  add column if not exists payment_reference text,
  add column if not exists payment_verified_at timestamptz,
  add column if not exists admin_notes text,
  add column if not exists review_notes text,
  add column if not exists reviewed_at timestamptz,
  add column if not exists reviewed_by uuid references auth.users(id);

update public.sasha_businesses b
   set owner_email = u.email
  from auth.users u
 where u.id = b.owner_user_id
   and b.owner_email is null;

alter table public.sasha_businesses
  drop constraint if exists sasha_businesses_status_check,
  add constraint sasha_businesses_status_check
    check (status = any (array['pending','changes_requested','approved','rejected','suspended','closed'])),
  add constraint sasha_businesses_package_price_check
    check (package_price is null or package_price >= 0),
  add constraint sasha_businesses_package_currency_check
    check (package_currency is null or package_currency ~ '^[A-Z]{3}$'),
  add constraint sasha_businesses_billing_cycle_check
    check (billing_cycle is null or billing_cycle = any (array['one_time','monthly','quarterly','annual'])),
  add constraint sasha_businesses_payment_status_check
    check (payment_status = any (array['not_set','pending','paid','overdue','waived','failed','refunded'])),
  add constraint sasha_businesses_package_name_check
    check (package_name is null or char_length(package_name) <= 100),
  add constraint sasha_businesses_payment_reference_check
    check (payment_reference is null or char_length(payment_reference) <= 160),
  add constraint sasha_businesses_admin_notes_check
    check (admin_notes is null or char_length(admin_notes) <= 4000),
  add constraint sasha_businesses_review_notes_check
    check (review_notes is null or char_length(review_notes) <= 2000),
  add constraint sasha_businesses_owner_email_check
    check (owner_email is null or char_length(owner_email) <= 254);

create or replace function public.set_sasha_owner_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select u.email into new.owner_email
  from auth.users u
  where u.id = new.owner_user_id;

  if new.owner_email is null then
    raise exception 'The signed-in account email could not be verified.';
  end if;
  return new;
end;
$$;

revoke all on function public.set_sasha_owner_email() from public, anon, authenticated;
drop trigger if exists sasha_owner_email_snapshot on public.sasha_businesses;
create trigger sasha_owner_email_snapshot
before insert on public.sasha_businesses
for each row execute function public.set_sasha_owner_email();

create or replace function public.guard_sasha_business_control_fields()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if not coalesce((select public.is_orbital_founder()), false) then
    if tg_op = 'INSERT' then
      new.status := 'pending';
      new.package_name := null;
      new.package_price := null;
      new.package_currency := null;
      new.billing_cycle := null;
      new.payment_status := 'not_set';
      new.payment_reference := null;
      new.payment_verified_at := null;
      new.admin_notes := null;
      new.review_notes := null;
      new.reviewed_at := null;
      new.reviewed_by := null;
    else
      if new.owner_user_id is distinct from old.owner_user_id then
        raise exception 'Business ownership can only be changed by platform administration';
      end if;
      if new.status is distinct from old.status then
        raise exception 'Business approval status can only be changed by platform administration';
      end if;
      if new.owner_email is distinct from old.owner_email
        or new.package_name is distinct from old.package_name
        or new.package_price is distinct from old.package_price
        or new.package_currency is distinct from old.package_currency
        or new.billing_cycle is distinct from old.billing_cycle
        or new.payment_status is distinct from old.payment_status
        or new.payment_reference is distinct from old.payment_reference
        or new.payment_verified_at is distinct from old.payment_verified_at
        or new.admin_notes is distinct from old.admin_notes
        or new.review_notes is distinct from old.review_notes
        or new.reviewed_at is distinct from old.reviewed_at
        or new.reviewed_by is distinct from old.reviewed_by then
        raise exception 'Commercial and review controls can only be changed by platform administration';
      end if;
    end if;
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    new.reviewed_at := now();
    new.reviewed_by := auth.uid();
  end if;

  new.updated_at := now();
  return new;
end;
$function$;

comment on column public.sasha_businesses.owner_email is 'Verified snapshot of the owner account email at business registration; private to the owner and founder.';
comment on column public.sasha_businesses.package_name is 'Commercial package agreed with the customer; entered by platform administration.';
comment on column public.sasha_businesses.payment_status is 'Manually maintained payment state; this field does not represent automated payment processing.';

-- Activation is the final release gate: approval, a recorded paid/waived
-- commercial state, verified owner identity, consent, and published knowledge.
create or replace function public.guard_sasha_assistant_activation()
returns trigger
language plpgsql
set search_path = ''
as $function$
declare
  business_record record;
begin
  if not coalesce((select public.is_orbital_founder()), false) then
    if tg_op = 'INSERT' then
      new.enabled := false;
    elsif new.enabled is distinct from old.enabled then
      raise exception 'Assistant activation can only be changed by platform administration';
    end if;
  elsif new.enabled then
    select b.status, b.owner_email, b.business_country, b.business_city,
           b.timezone, b.currency_code, b.business_description,
           b.services_summary, b.privacy_notice_accepted_at,
           b.terms_accepted_at, b.payment_status, b.package_name,
           b.package_price, b.package_currency, b.billing_cycle,
           b.payment_verified_at
      into business_record
      from public.sasha_businesses b
     where b.id = new.business_id;

    if not found then
      raise exception 'A valid business workspace is required before activation.';
    end if;
    if business_record.status <> 'approved' then
      raise exception 'Approve the business application before activating its assistant.';
    end if;
    if nullif(btrim(business_record.owner_email), '') is null
       or nullif(btrim(business_record.business_country), '') is null
       or nullif(btrim(business_record.business_city), '') is null
       or nullif(btrim(business_record.timezone), '') is null
       or nullif(btrim(business_record.currency_code), '') is null
       or nullif(btrim(business_record.business_description), '') is null
       or nullif(btrim(business_record.services_summary), '') is null
       or business_record.privacy_notice_accepted_at is null
       or business_record.terms_accepted_at is null then
      raise exception 'Complete the customer identity, business profile and consent checklist before activation.';
    end if;
    if business_record.payment_status not in ('paid','waived') then
      raise exception 'Record verified payment or an approved waiver before activation.';
    end if;
    if business_record.payment_status = 'paid'
       and (business_record.package_name is null
         or business_record.package_price is null
         or business_record.package_currency is null
         or business_record.billing_cycle is null
         or business_record.payment_verified_at is null) then
      raise exception 'Record the package, agreed price, billing cycle and payment verification before activation.';
    end if;
    if not exists (
      select 1 from public.sasha_knowledge_items k
       where k.business_id = new.business_id and k.is_published = true
    ) then
      raise exception 'Publish at least one reviewed business knowledge item before activation.';
    end if;
  end if;

  new.updated_at := now();
  return new;
end;
$function$;
