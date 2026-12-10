# Adaptive lesson coach: private preview
The founder preview exercises two tracks using one loop and one component. The coach asks for missing setup, teaches a concept without jumping ahead, gives one action with a check, and keeps the learner's answers between activities. The original reading is still available under **Lesson notes**. The coaching path adjusts but the published plan and recorded progress are not overwritten.

## Quick founder test
Open a deployment or a CapCut activity in a signed-in account on the coaching preview.
- Deployment: ask “What is a database?”, then reply “Plain HTML/CSS”. Choose Compare options, pick “GitHub Pages”, then say “I switched to Cloudflare Pages”. The host and next action should change. Try another goal with “Next.js + Django + Postgres” instead; the path now includes connecting the database and the host criteria should be different.
- CapCut: answer “Phone”, ask “What does trim mean?”, say “I don’t have footage” (or type the plain apostrophe), then say “I added a clip” and “I moved to my laptop”. Confirm the next action adapts. Use the trim activity for the screenshot-feedback panel. Keep screen recordings personal-data-free.
- Reload or open another activity in the same journey. Check that known setup remains. Other accounts must not see it.

The first pass uses a reusable bounded conversation layer with starter flows for the two tracks. Supported glossary and setup turns work without a key. Optional model-backed blocker explanations do not write facts or change progress; no live provider check is required to try the scripted examples. 

## Isolated tester deployment
The coach is enabled in the invite-only pilot, not on the main app. Only members with an active invite can read or write coach sessions. With the pilot's server-side OpenAI key configured, unfamiliar questions can request an explanation. These calls count against the same pilot allowances as plan generation and screenshot feedback. When the allowance is exhausted, the learner can still use the built-in steps and open their history.

Before inviting users, make a fresh staged build after saving the key. Then test invited signup, plan creation, guided coaching, a model-backed question, and resume after reload. Never put the key in code or use a public frontend variable.

Reference starting points: [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages), [Cloudflare Pages](https://developers.cloudflare.com/pages/framework-guides/deploy-anything/), [Django on Render](https://render.com/docs/deploy-django), [Django on Railway](https://docs.railway.com/guides/django), and [Next.js on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs).
