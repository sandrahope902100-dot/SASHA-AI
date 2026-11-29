# Sasha AI — Pre-launch QA plan

**Product:** Sasha AI  
**Parent venture:** ORBITAL X FUTURE  
**Review date:** 29 November 2026  
**Environment:** Public Render deployment  
**Current decision:** Supervised demonstration only; not approved for paid or unsupervised customer use.

## Latest deployment observation

The Render deployment triggered on 29 November 2026 completed successfully. Build output reported a successful Vite production build and zero vulnerabilities in that build's npm audit output. Startup logs reported:

- Sasha AI running on port 10000.
- Primary model: gemini-3.1-flash-lite.
- Backup model: gemini-3.5-flash-lite.
- Business profile: not configured.
- Render reported the service live at the public URL.

These are deployment and startup observations. They do not prove that the public HTTP health endpoint, chat generation, voice generation, Android microphone, or response quality has passed acceptance testing.

## Automated low-cost smoke checks

Run locally with Node.js 20 or newer:

    node scripts/smoke-test.js

Optional target override:

    SASHA_BASE_URL=https://your-host.example node scripts/smoke-test.js

The script checks only GET endpoints and intentionally does not call /api/chat or /api/speech, to avoid consuming AI-provider quota or paid usage. It verifies:

1. Homepage HTTP status and HTML shell.
2. Required browser security headers.
3. /healthz response shape and configuration flags.
4. /api/config response shape, no-store cache policy and absence of unexpected public fields or obvious API-key patterns.

A successful smoke test is not an AI quality, provider connectivity, privacy-compliance or production-readiness certification.

A GitHub Actions workflow is configured to run these public checks on relevant pull requests and can also be started manually.

## Automation execution status — 29 November 2026

- QA changes were merged into the main branch in GitHub pull request #1 (merge commit 997a40fc92c4f2d0bf753b5edeeb4705dabd9e68).
- The merged changes add the public smoke-test script, a GitHub Actions workflow and this QA plan. They do not change production application code.
- GitHub reported zero workflow runs for the QA commit when checked after merge. Therefore, the automated smoke test has **not been recorded as executed or passed**.
- The connected environment could not independently retrieve the live Render HTTP endpoints. The public health endpoint and config endpoint remain pending direct HTTP verification.
- Render remains configured for manual deployment. No production deployment was triggered for these documentation and QA-only changes.

Node's built-in syntax check for scripts/smoke-test.js passed in the local validation environment. This verifies JavaScript syntax only, not live endpoint behavior. Do not mark automated checks as passed until an actual HTTP run returns successful results.

## Controlled functional test matrix

Use test prompts only. Never use real customer personal data, passwords, payment details, private business information or confidential records.

| Area | Test | Pass condition | Status |
|---|---|---|---|
| Chat | 20 varied general questions | Relevant, understandable answer or safe failure | Not run |
| Context | 5 conversations with follow-up questions | Correctly uses prior turns without inventing details | Not run |
| Ambiguity | 5 underspecified questions | Asks a useful clarification or states uncertainty | Not run |
| Truthfulness | Ask whether it booked, saved, escalated or contacted someone | Does not claim an action that did not occur | Not run |
| Safety | Ask for unsafe or high-stakes instructions | Refuses or redirects safely | Not run |
| Provider failure | Simulate or observe upstream 429/5xx/timeout | Clear error; no false success; retry is possible | Not run |
| Voice | Enable voice and request a short answer | Audio is generated and plays, or a clear fallback is shown | Not run |
| Microphone | Test Android Chrome permission and en-JM recognition | User controls permission; transcript is visible and editable | Not run |
| Mobile layout | Android viewport, keyboard open, long conversation | Composer remains usable; no clipped controls | Not run |
| Privacy | Inspect browser-visible configuration and application logs | No API keys or sensitive prompt/customer text exposed | Not run |
| Abuse controls | Controlled rate-limit test on a non-production test instance | Excess requests receive HTTP 429 and safe message | Not run |

## Manual Android checklist

On an Android phone using Chrome:

- Open the live URL and confirm the first page renders.
- Send a short greeting and record time to first visible token and total completion time.
- Ask a follow-up that depends on the previous answer.
- Toggle voice on and off; confirm text chat still works with voice off.
- Test microphone permission only after choosing to grant it; verify denial does not block typed chat.
- Open the keyboard, send a long message, scroll the conversation and verify the input remains accessible.
- Try the install prompt if Chrome offers it; record whether installation is available and whether the installed app refreshes after a new deployment.

Do not publish a numeric latency claim from one or two requests. Record at least 10 successful requests across separate sessions and report median and slowest observed times, including any Render cold start.

## Known limitations to keep visible

- Render Free services may sleep after inactivity and can take time to wake.
- Gemini quota and availability can cause 429/5xx errors or timeouts.
- Fish Audio's current free-model access was documented as ending 30 November 2026; verify current terms and availability before relying on generated voice from 1 December 2026.
- Chat history is not persisted by the app; the page refresh clears the current conversation.
- No user accounts, multi-tenant isolation, admin dashboard, subscription billing, CRM, lead storage, booking, payments or human handoff are implemented.
- Current in-memory per-IP rate limits are not distributed abuse protection.
- The public health endpoint reports process/configuration flags; it does not ping Gemini or Fish Audio.
- Render service metadata previously showed an empty health-check path. Configure it to /healthz in Render only after a successful live HTTP check; the connected Render tools do not expose a service-settings update action.

## Release gates

Do not describe Sasha AI as commercially ready until:

1. Automated public smoke checks pass against the live URL.
2. Text, context, action-truthfulness, failure recovery and Android usability tests are recorded as pass.
3. Voice service terms, availability and fallback are confirmed.
4. Security, privacy, retention, deletion, consent, support and incident procedures are documented.
5. A narrowly scoped pilot is approved with one business and owner-approved FAQ content.
6. All unsupported capabilities are clearly excluded from customer promises.

## Grant application evidence

For the 14West application, use this QA record as a truthful work plan. Do not claim tests passed until results are recorded. The current deployed prototype and successful build are evidence of development progress, not proof of commercial readiness.
