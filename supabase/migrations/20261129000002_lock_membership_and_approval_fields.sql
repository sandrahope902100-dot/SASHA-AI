-- Lock membership and approval fields until secure invitation and platform-approval workflows exist.
-- This migration deliberately removes self-service membership mutation and self-approval paths.

-- Membership changes must go through a future verified invitation/acceptance workflow.
drop policy if exists memberships_add_by_admin on public.business_memberships;
drop policy if exists memberships_update_by_admin on public.business_memberships;
drop policy if exists memberships_remove_by_admin on public.business_memberships;
revoke insert, update, delete on public.business_memberships from authenticated;

-- Business owners may edit profile content, but cannot set or change its approval timestamp.
revoke insert, update, delete on public.business_profiles from authenticated;
grant insert (business_id, profile) on public.business_profiles to authenticated;
grant update (profile) on public.business_profiles to authenticated;
grant delete on public.business_profiles to authenticated;

-- Business owners may edit knowledge content, but cannot mark their own documents approved.
revoke insert, update, delete on public.knowledge_documents from authenticated;
grant insert (business_id, title, content) on public.knowledge_documents to authenticated;
grant update (title, content) on public.knowledge_documents to authenticated;
grant delete on public.knowledge_documents to authenticated;
