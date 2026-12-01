create or replace function public.get_sasha_public_assistant(p_slug text)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $function$
  select jsonb_build_object(
    'assistant', jsonb_build_object(
      'public_slug', a.public_slug,
      'display_name', a.display_name,
      'greeting', a.greeting,
      'branding_mode', a.branding_mode
    ),
    'business', jsonb_build_object(
      'business_name', b.business_name,
      'industry', b.industry,
      'business_country', b.business_country,
      'business_city', b.business_city,
      'business_region', b.business_region,
      'timezone', b.timezone,
      'currency_code', b.currency_code,
      'business_description', b.business_description,
      'services_summary', b.services_summary,
      'opening_hours', b.opening_hours,
      'service_area', b.service_area,
      'preferred_language', b.preferred_language,
      'website_url', b.website_url,
      'public_contact_email', b.public_contact_email,
      'public_contact_phone', b.public_contact_phone
    ),
    'knowledge', coalesce((
      select jsonb_agg(jsonb_build_object(
        'item_type', published.item_type,
        'title', published.title,
        'content', published.content
      ))
      from (
        select k.item_type, k.title, left(k.content, 2500) as content
        from public.sasha_knowledge_items k
        where k.business_id = b.id
          and k.is_published = true
        order by k.created_at asc
        limit 30
      ) published
    ), '[]'::jsonb)
  )
  from public.sasha_assistants a
  join public.sasha_businesses b on b.id = a.business_id
  where a.public_slug = lower(trim(p_slug))
    and a.enabled = true
    and b.status = 'approved'
  limit 1;
$function$;

revoke all on function public.get_sasha_public_assistant(text) from public;
revoke all on function public.get_sasha_public_assistant(text) from anon, authenticated;
grant execute on function public.get_sasha_public_assistant(text) to anon;
