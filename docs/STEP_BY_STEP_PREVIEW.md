# Step by Step UI: review checklist

## Design rules

- Cream and aubergine in light mode, plum and marigold in dark mode. Use the staircase as a progress indicator, not as a repeating background or mascot.
- The journey view shows milestone and activity titles; explanations and examples belong inside the lesson. Keep a single primary Start/Continue control near the top.
- A Start link is an intentional progress action. Ordinary activity links and prefetching must not mark a step started. Do not ask learners to dismiss an “activity started” confirmation. Announce a saved start and retain explicit retries.
- Use Radix, already in the app, for keyboard/focus-aware dialogs. The completion dialog reports a saved result and gives an immediate next action. Ask before replacing an active plan version, and retain the prior plan and its progress. Do not add a new CSS framework or animation dependency for this pass.
- Use reserved inline status space for coach loading; never show invented generation percentages. Move the staircase only after a saved completion. Honor system Reduce Motion. Visual aids must clarify a lesson instruction, like the cut point in the five-second CapCut exercise.
- No changes to authentication rules, AI providers, credits, production deployment, or pilot terms. The preview should use an isolated datastore and never consume real invite seats.

## Page and action review

| Surface | Primary action | Checks |
| --- | --- | --- |
| Home | Use invite, continue journey, or start a goal, depending on state | Returning account navigation should not repeat the library link in the next-step area; sign-out and theme change stay available. |
| Sign-in/invite dialog | Sign in or join pilot | Read terms without losing the form; age/terms stays a required decision; submitting disables duplicates; failed submissions retain values. |
| Onboarding | Continue, one question at a time | Examples fill editable input; previous answers can be edited, retry keeps the draft, and no new confirmation page is inserted before plan review. |
| Plan review | Use this plan | Activating opens the journey automatically; switching away from an active plan requires confirmation. Adjustments keep drafts and reuse the failed request when retried. Hide version picker with only one version. |
| Dashboard | Continue the featured journey/goal | The featured item is not repeated in the list below. New goal lives in the workspace header. |
| Journey library | Open a journey | Search and filters never navigate by themselves. Clear returns to all journeys; no-empty-results state offers a clear reset. |
| Journey | Start or continue near the top | Links go to the selected step. Full lesson copy is absent. The staircase reflects recorded completion. |
| Activity/coach | Do the task, then mark complete | One-tap start, inline coach wait, preserved draft on errors, no duplicate saves, completion dialog with next step. Resources and screenshot consent still use their existing controls. |
| Privacy/terms | Read and return | Reachable before signup; link opens separately to avoid dropping in-progress signup. No vendor data or legal copy changes. |

Run tests and lint from frontend. Use a local synthetic test account for the end-to-end path with no model key; this does not verify the live model or real-device iOS behavior. Do not promote a branch preview to the tester deployment without separate review.
