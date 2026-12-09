# IJE development audit

**Baseline:** `development` at `1decb1661e03a8480d53cd5552a293aff7cf45a1` (dashboard and journey library integration). The default `production` branch was 25 commits behind when reviewed. Branch contents are not evidence of a deployed application.

## Readout

IJE has moved past a concept: a learner can describe a goal, clarify it, review and activate a versioned plan, open activities and adaptive lessons, and mark progress. The dashboard and journey library make that work recoverable. The next milestone should be one complete **practice and feedback** loop, not more broad feature coverage. That is the shortest way to test whether IJE gives learners more useful direction than ChatGPT or YouTube.

## What exists today

| Area | Implemented in the baseline | Still missing or unverified |
| --- | --- | --- |
| Entry and accounts | Goal-first landing and adaptive onboarding; editable interpretation; temporary anonymous draft and authenticated resume; email/password and Google sign-in paths. | Account recovery and a verified deploy using real Google credentials. |
| Plan | Validated curriculum schema; generation, retries and retained plan versions; review and active-version selection. | Real-provider quality, cost and latency measured across representative goals. |
| Learning workspace | Dashboard; searchable journey library; active journey and activity views; saved adaptive lessons with a display boundary for verified resources; progress controls. | Direct resume to the exact next activity; automatic vetted resource retrieval; evidence that learners finish a journey. |
| Practice and tutoring | Data models for submissions, feedback, competence evidence and tutoring. | Learner-facing submission, rubric feedback, evidence history and tutor chat. The schema is not the feature. |
| Delivery and checks | A local development Compose stack, documented provider configuration, Django tests and Vitest tests. | Repeatable CI and browser smoke checks, staging verification, production hardening and a private beta. |

The repository backlog marks **10 of 18 tasks done**. See [development backlog](DEVELOPMENT_BACKLOG.md), [product plan](PRODUCT_PLAN.md), [curriculum generation](CURRICULUM_GENERATION.md), [journey workspace](JOURNEY_WORKSPACE.md) and [lesson experience](LESSON_EXPERIENCE.md).

## Architecture worth keeping

- **Next.js App Router** owns the learner experience and same-origin API handlers. The browser does not need to hold raw JWTs in JavaScript; auth handlers use HTTP-only cookies. See [frontend app](../frontend/app) and [backend proxy](../frontend/app/api/_lib/backend.js).
- **Django REST Framework + PostgreSQL** owns learner records, account-scoped data, plan versions and persisted lessons. Deterministic providers support local testing; optional real providers are documented separately. See [accounts routes](../backend/accounts/urls.py), [learning routes](../backend/learning/urls.py), and [learning services](../backend/learning/services).
- **Versioned, validated plans** are a valuable foundation: keep current and past plans distinct, and associate future submission evidence with the activity/version the learner actually used.

## Priorities

1. **Make one task demonstrably teachable.** Choose one narrow adult beginner goal with an observable result. Send the learner from the dashboard to the exact next activity, give them a short lesson and one text-based exercise, accept their response, return two or three rubric criteria and one next action, and save it. Clearly distinguish “opened” from “completed”; opening a lesson should never count as completing practice.
2. **Make the flow reliable before inviting a beta.** Keep stable loading, empty, retry and error states. Lesson-generation and progress requests currently replace the activity detail independently, so out-of-order responses can regress visible state. Reconcile just the slices each response owns and add an out-of-order test. Separately prevent duplicate paid calls by recording an in-flight generation attempt before provider work; keep retries explicit and log latency, failures and spend. See [activity workspace](../frontend/app/journey/%5BgoalId%5D/activities/%5BactivityId%5D/activity-workspace.jsx), [plan generation service](../backend/learning/services/curriculum_planning.py) and [lesson service](../backend/learning/services/lesson_content.py).
3. **Prepare a private staging release.** Update Next.js before deployment: 16.4.4 triggered an upgrade warning, and [Vercel lists it in an affected range](https://github.com/vercel/next.js/security/advisories/GHSA-pc58-hwjq-p385). Make missing secrets and insecure settings fail closed outside development, and keep the existing local setup separate. Confirm Postgres migrations, session security, staging auth, account recovery and a simple data deletion process. Use shared rate limits if running multiple workers. Avoid putting raw goal text in a URL when restarting an archived goal; pass a goal ID or an owner-scoped draft instead. Run a deterministic signup-to-completion browser check in CI, then separately test real providers in staging. See [settings](../backend/ije_api/settings.py), [development Compose file](../docker-compose.yml) and [journey links](../frontend/app/journeys/journey-navigation.js).
4. **Test the differentiator.** Invite 5–10 consenting adult learners to try one comparable goal using IJE and their usual ChatGPT or YouTube approach. Measure task completion, rubric quality, time to usable output and which tool they would use again. Record where they stop and why. Use those observations to decide whether to invest next in resource retrieval, tutoring or broader skill coverage. Keep billing out of this validation milestone.

## Design acceptance

Apply a consistent visual hierarchy and reusable color roles across the landing page, onboarding, plan review, dashboard, library and activity workspace. Prioritize one obvious next step per view, retain keyboard focus and meaningful status labels, and check both small mobile and desktop viewports. Follow the device appearance by default, with a persistent manual light or dark choice. Do not change learner ownership, auth or data behavior as part of a visual refresh unless separately tested.

**Scope:** repository source review and reported GitHub checks for the pinned baseline. No production deployment or real-provider behavior was assumed.

## Verification of the redesign branch

- `npm ci`, frontend lint, and **66 frontend tests** passed.
- The Next.js production build completed with a security warning for the existing 16.4.4 pin. Dependencies were not changed in this redesign.
- **89 Django tests** passed against an isolated local PostgreSQL 16.2 server. This does not verify the documented PostgreSQL 17+ deployment environment or credentials.

- Local Chromium verified landing, onboarding, dashboard and the journey library at 390px and 1440px. Light/Dark/System modes, reload persistence and navigation passed. On the 390px viewport, a seeded plan rendered in plan review, journey and activity views in both themes; the deterministic lesson generated and activity progress could be started and marked complete.
