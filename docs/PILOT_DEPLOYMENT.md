# Deploy the five-seat CapCut pilot

Use a **separate Vercel project** and a **new empty Neon database**. Do not clone preview learners. Use this branch as the pilot project's production branch; leave existing IJE deployment aliases and protection unchanged. A production domain in the separate pilot project is just the pilot link, not a rollout of the main app.

Settings for the pilot environment:

- Set `IJE_INVITE_ONLY=1` for both services. Do not expose the pilot URL before negative sign-up and unauthenticated AI tests pass. Keep previews protected.
- Supply a fresh `DJANGO_SECRET_KEY`, `DATABASE_URL` and (if available) `DATABASE_URL_UNPOOLED`. The backend build applies migrations and provisions seats from `IJE_PILOT_INVITE_DIGESTS`.
- Create five independent random codes with at least 192 bits each. Keep the plain codes with the owner, never in Git, URLs, or environment settings. Pass just the comma-separated lowercase hex SHA-256 digests in `IJE_PILOT_INVITE_DIGESTS`. Redeployment will not reset redeemed codes or usage. The seeder will not widen an existing cohort.
- Set `IJE_CAPCUT_PILOT=1`, `GOAL_INTERPRETATION_PROVIDER=openai`, `CURRICULUM_GENERATION_PROVIDER=openai`, and `LESSON_GENERATION_PROVIDER=openai`. Add a dedicated pilot project's `OPENAI_API_KEY` as a Vercel secret only when ready to test. Never copy it into Git or chat.
- The backend reserves up to 20 provider requests per learner and 100 for the cohort, including retries and failed provider calls. Caps persist across redeployments and are not a dollar guarantee. Remove the pilot's API key and redeploy to disable AI, or revoke the pilot key in the provider console to stop AI immediately without modifying preview credentials.

Verify locally and on the pilot URL:

1. A clean browser reaches IJE without a Vercel account; without a valid code, sign-up fails, Google sign-up is blocked, and goal interpretation requires a signed-in invited learner.
2. Verify one-time redemption and sign-in on mobile. For the preflight, use disposable test codes and a disposable database before provisioning the final five seats.
3. Open the CapCut lesson, crop and submit a non-personal timeline screenshot, validate a specific observation and next action, reload and make one revision. Check a physical iPhone and Android device, including the native upload picker.
4. Invite five adult beginners only after the hosted test succeeds. Track who finishes the first trim, how long it takes, and what they change on retry. No invitations go out automatically.
