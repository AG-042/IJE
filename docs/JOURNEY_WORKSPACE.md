# Journey workspace

Task 9 turns an activated curriculum version into the learner's navigable workspace. The workspace always reads from a goal's active, published version; retained drafts and superseded versions stay available through plan review but do not appear as the active journey.

## Routes and progress

- `GET /api/v1/goals/{goal_id}/journey/` returns the active journey, milestones, ordered activities, and aggregate completion.
- `GET /api/v1/goals/{goal_id}/journey/activities/{activity_id}/` returns an activity action brief and previous/next navigation.
- `POST /api/v1/goals/{goal_id}/journey/activities/{activity_id}/progress/` accepts `start` or `complete`.

All routes require authentication and hide goals or activities owned by another learner. A goal without an active published version returns `journey_not_ready`. Progress updates are idempotent: starting preserves the original start time, completion records 100%, and completed work cannot be regressed by starting it again.

The current activity is the most recently started in-progress activity. If none is in progress, the first incomplete activity is suggested. Overall completion is based on completed activity count, not an invented partial percentage.

## Lesson and resource extension

The activity page shows the generated objective, instructions, expected evidence, exercises, and progress controls immediately. On first open it also requests one adaptive lesson, saves the validated Markdown to the concrete activity, and reuses it on later visits. Lesson failure does not hide the action brief or prevent progress updates.

The supporting-resource panel displays only saved, verified links. Task 10 does not retrieve or verify links; Task 11 owns that work. See [the lesson experience contract](LESSON_EXPERIENCE.md) for the generation lifecycle, provider configuration, and resource boundary.

Progress belongs to the concrete activity records in a retained plan version. Activating another version shows that version's progress, and reactivating an older version restores the progress previously made against it.
