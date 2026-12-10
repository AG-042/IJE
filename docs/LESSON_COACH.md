# Adaptive lesson coach: private preview
The pilot exercises two tracks using one loop and one component. The coach asks for missing setup, teaches a concept without jumping ahead, gives one action with a check, and keeps the learner's answers between activities. The original reading is still available under **Lesson notes**. The coaching path adjusts but the published plan and recorded progress are not overwritten.

## Quick founder test
Open a deployment or a CapCut activity in a signed-in account on the coaching preview.
- Deployment: ask “What is a database?”, then reply “Plain HTML/CSS”. Choose Compare options, pick “GitHub Pages”, then say “I switched to Cloudflare Pages”. The host and next action should change. Try another goal with “Next.js + Django + Postgres” instead; the path now includes connecting the database and the host criteria should be different.
- CapCut: answer “Phone”, ask “What does trim mean?”, say “I don’t have footage” (or type the plain apostrophe), then say “I added a clip” and “I moved to my laptop”. Confirm the next action adapts. Use the trim activity for the screenshot-feedback panel. Keep screen recordings personal-data-free.
- Reload or open another activity in the same journey. Check that known setup remains. Other accounts must not see it.

The first pass uses a reusable bounded conversation layer with starter flows for the two tracks. Supported glossary and setup turns work without a key. Optional model-backed blocker explanations do not write facts or change progress; no live provider check is required to try the scripted examples. The builder preview is separate from the CapCut tester project; do not merge or redeploy the latter until reviewed.

Reference starting points: [GitHub Pages](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages), [Cloudflare Pages](https://developers.cloudflare.com/pages/framework-guides/deploy-anything/), [Django on Render](https://render.com/docs/deploy-django), [Django on Railway](https://docs.railway.com/guides/django), and [Next.js on Vercel](https://vercel.com/docs/frameworks/full-stack/nextjs).
