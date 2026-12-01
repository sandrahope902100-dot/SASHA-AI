create or replace function public.enforce_sasha_business_onboarding()
returns trigger
language plpgsql
set search_path = ''
as $function$
begin
  if nullif(btrim(new.owner_contact_name), '') is null
     or nullif(btrim(new.business_country), '') is null
     or nullif(btrim(new.business_city), '') is null
     or nullif(btrim(new.timezone), '') is null
     or nullif(btrim(new.currency_code), '') is null
     or nullif(btrim(new.business_description), '') is null
     or nullif(btrim(new.services_summary), '') is null
     or new.privacy_notice_accepted_at is null
     or new.terms_accepted_at is null
     or nullif(btrim(new.consent_version), '') is null then
    raise exception 'Complete the required business onboarding fields and accept the privacy notice and service terms before submitting.';
  end if;
  return new;
end;
$function$;

drop trigger if exists sasha_business_onboarding_required on public.sasha_businesses;
create trigger sasha_business_onboarding_required
before insert on public.sasha_businesses
for each row execute function public.enforce_sasha_business_onboarding();

revoke all on function public.enforce_sasha_business_onboarding() from public, anon, authenticated;
