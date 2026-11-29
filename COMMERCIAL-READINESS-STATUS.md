# Sasha AI Commercial Readiness — Engineering Status

**Date:** 29 November 2026  
**Owner:** ORBITAL X FUTURE  
**Scope:** Isolated engineering branch only  
**Production changes:** None  
**Paid resources created:** None  
**Decision:** NOT CLEARED for paid or unsupervised commercial customer use

## Verified automated results

Latest successful GitHub Actions run: https://github.com/sandrahope902100-dot/SASHA-AI/actions/runs/46280394950

- Frontend production bundle build: PASS
- Backend smoke tests: 6 passed, 0 failed, 0 skipped
- Isolated PostgreSQL 16 migration/bootstrap: PASS
- Two-business tenant isolation checks: PASS
  - Roofing dummy owner sees only the roofing business, profile, and knowledge record.
  - Salon dummy owner sees only the salon business, profile, and knowledge record.
  - Cross-tenant knowledge insert is rejected by row-level security.
  - New business registration defaults to pending approval.
  - Owner membership is created automatically.
  - Self-activation of a new business is rejected.
  - Direct owner update of approval status is rejected.

These database checks ran against a temporary PostgreSQL 16 service created for the GitHub Actions job, using mock Supabase auth roles/schema/function. They did not connect to or modify the live Supabase project. They are evidence for the SQL policies in this branch, not proof that the policies have been applied to Supabase or wired into the running app.

## Additional security hardening completed

A follow-up migration moved privileged authorization helpers from the exposed `public` schema into a restricted `private` schema. It also removed default public execution rights, granted only the permissions required by authenticated RLS policy evaluation, and updated every dependent policy before removing the old public functions. CI verifies the anonymous role cannot access the private schema or invoke the helpers.

This is an isolated PostgreSQL test result. The migration has not been applied to the live Supabase project.

## Membership and approval safety boundary

Self-service membership mutation is intentionally disabled. The current policy foundation does not yet contain a verified invitation, acceptance, or platform-operator approval workflow, so granting owners direct membership-write privileges would create an unsafe access-grant path. Profile and knowledge content remain editable by authorized business owners/admins, but approval fields are protected from those users until a separate trusted approval workflow exists.

## Current implementation boundary

The current deployed application is still a single general chat prototype with an optional one-business-per-deployment environment profile. The new tenant schema and policies exist only on the isolated branch. The application does not yet authenticate business users or load tenant-specific data through this schema.

## Commercial blockers still open

1. Integrate Supabase Auth into the server and client: registration, verified email, login, logout, password reset, session refresh, and account recovery.
2. Enforce authorization server-side on every business API route. Never trust a business ID supplied by the browser without validating the authenticated user's active membership.
3. Connect tenant-aware profile and approved-knowledge retrieval to the chat request; prove that retrieved context is scoped to the authenticated business.
4. Implement owner/admin screens and secure invitations/membership management, including approval and suspension actions restricted to an authorized platform operator.
5. Add customer consent, privacy notice, retention/deletion/export procedures, access logging, incident response, and a human escalation process.
6. Add distributed rate limiting and enforce per-business and global provider usage budgets before exposing the AI endpoint to public customers.
7. Pin exact dependency versions and commit a reproducible lockfile; run dependency and secret scanning.
8. Test real Supabase Auth and RLS in a separate free/approved test project or another genuinely isolated Supabase environment. Do not use the production project for tests.
9. Perform Android Chrome/PWA, microphone, voice provider, accessibility, cross-browser, error/retry, load, and security acceptance tests.
10. Conduct an independent security review and obtain legal/privacy review for the jurisdictions and data types served.

## Release gate

Do not merge this branch into main, deploy it to the live Render service, collect customer data, or sell business-specific service until the blockers above are addressed, the complete acceptance suite passes against the actual isolated Supabase integration, and the business owner explicitly approves the release.

A green CI run means only that the checks in that workflow passed. It is not a commercial certification, uptime guarantee, security audit, or legal compliance determination.
