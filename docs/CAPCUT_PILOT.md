# IJE: first learner pilot

## Owner-only smoke test

1. Sign in to the **protected Preview** with the existing IJE test goal, or create a goal to trim and export a short video on a phone in CapCut.
2. Open the CapCut journey’s **Practice one trim** activity. The screenshot panel appears only for a CapCut trim practice with an exercise and when the backend review is enabled.
3. Use a non-personal example: crop the CapCut timeline to the clip and duration. Check that the control requires consent, returns a concrete observation and one next step, and offers a second attempt.
4. Reload. Check that the feedback remains, but no image is stored. Try a corrupt file before inviting any learners; it should not consume an attempt.
5. Confirm that leaving the pilot disabled means neither the control nor the API is available to normal production users.

IJE forwards a normalized screenshot to OpenAI only after consent, does not keep the image, and saves the AI feedback. Screenshots cannot establish playback quality, accuracy of a before/after comparison, or ownership of footage. Feedback is guidance, not formal grading. The backend limits review attempts per exercise and per account and rejects concurrent requests for an account.

## Before the five-person pilot

- Use an isolated deployment and database. Keep the existing preview and production unchanged.
- Require individual pilot access and gate the AI endpoints, including onboarding, before exposing it to browsers outside the Vercel project.
- Verify the flow on iPhone and Android with a synthetic or consented screenshot. Check the provider, total usage, and the kill switch. Send invitations only after this works.
- Give each adult beginner the same exercise with no live coaching. Record whether they finish, approximate time, where they need help, and what changed on the retry. Do not collect unrelated footage or personal screenshots.
