# Curriculum generation and version lifecycle

Task 8 turns a completed onboarding interpretation into a validated curriculum draft. The operation is authenticated, synchronous, and stateless at the provider boundary. Django persists a version only after the Task 7 `CurriculumPlanDraft` contract accepts the complete response.

## Provider selection

Local development uses the explicit deterministic demo provider:

```env
CURRICULUM_GENERATION_PROVIDER=deterministic
CURRICULUM_MODEL=gpt-6-sol
CURRICULUM_REASONING_EFFORT=medium
CURRICULUM_TIMEOUT_SECONDS=60
CURRICULUM_MAX_OUTPUT_TOKENS=12000
CURRICULUM_GENERATION_THROTTLE=5/hour
```

The deterministic provider exists for predictable development and tests. It creates a representative four-activity route but is not AI generation and should not be presented as such.

To use OpenAI, set `CURRICULUM_GENERATION_PROVIDER=openai` and provide `OPENAI_API_KEY` only in the backend environment. The browser never receives this key. OpenAI mode uses the Responses API with the Pydantic curriculum schema as a Structured Output, `store=False`, `gpt-6-sol`, and medium reasoning by default. It does not silently fall back to demo mode.

The provider input contains only the saved goal interpretation, constraints, timing, a selected base-version plan, and the learner's optional change note. It excludes credentials, email addresses, and unrelated profile data. Logs contain provider, model, duration, request ID, goal ID, and a safe error category—not the goal, answers, plan content, or credentials.

OpenAI Structured Outputs can return refusals or incomplete responses outside the expected schema, so those cases are handled separately and are not retried internally. A locally invalid or relationally inconsistent curriculum is retried once. Timeouts, rate limits, refusals, incomplete responses, and other provider failures return recoverable API errors to the browser. This follows the [official OpenAI Structured Outputs guidance](https://developers.openai.com/api/docs/guides/structured-outputs?api-mode=responses).

## Learning progression

Onboarding prioritizes decisions that change the result, such as digital versus printed output,
before generic schedule or learning-preference questions. It keeps the three-question maximum,
uses `constraints` for format/scope requirements and `starting_point` for existing project context,
and carries confirmed choices into the saved interpretation. Unknown choices remain explicit;
they are resolved before dependent work instead of silently defaulting to a format. Questions
with missing choices are retried once, then fail recoverably rather than being paired with generic
choices that may not answer the dynamic question.
Question wording, hints, and quick choices must reflect the particular goal and prior answers;
the hint explains how the answer changes the route. The deterministic onboarding provider remains
a generic demo scaffold. The onboarding screen shows the spark during loading and the interpreted
subject beside each follow-up rather than a fixed generic context label.

Plan shape follows intent and dependencies: bounded tasks get a short preparation/action/check
route, substantial projects get deliverable stages, and broader learning goals get progressive
instruction and practice. Beginner status adds guidance without automatically adding a course.
All shapes share the existing curriculum contract; these are prompt decisions, not new stored
plan types. A sub-week task uses the schema's one-week minimum, while the review screen shows
summed activity effort in minutes/hours and shows week-based pacing only above one week.

The OpenAI prompt requires beginner plans to introduce essential concepts, guide tool or material
selection, and include setup with an observable readiness check before dependent practice. It
uses small guided examples and practice as appropriate to the goal, with
prerequisites named in activity instructions. Existing projects and project-based preferences do
not imply technical competence. Experienced learners receive only the readiness checks they need.

Unknown equipment, budget, or platform must remain unknown; tool recommendations are conditional
and their current suitability is a resource-verification task. Learner corrections take precedence
over a prior plan, and regeneration must repair prerequisite gaps rather than preserving them.
Task 10 expands the planned lessons and Task 11 verifies resources; required setup and foundation
activities must already be present in the generated curriculum. This is prompt guidance, not a
semantic guarantee provided by schema validation. Existing saved versions are unchanged until the
learner regenerates a plan.

For prompt evaluation, review a generated beginner illustration plan for tool-choice guidance,
setup/save/reopen evidence, and basic drawing instruction before character/story work. Also check
a beginner hosting plan for project-type identification before hosting choices, and an experienced
learner's plan for unnecessary introductory work. Check schema validity separately from these
learning-quality criteria. Live evaluations should not save or activate a version automatically.
Also verify that an ambiguous picture-book goal asks about the intended output format first,
and that a bounded deployment task produces a short route instead of a general development course.

## Authenticated API

- `GET /api/v1/goals/{goal_id}/curriculum/?version={version_id}` returns plan metadata, the active version ID, the selected full version, and summaries of all retained versions.
- `POST /api/v1/goals/{goal_id}/curriculum/generate/` accepts `request_id`, `base_version_id`, and `change_request`.
- `POST /api/v1/goals/{goal_id}/curriculum/versions/{version_id}/activate/` publishes or reactivates a retained version.

Every query is scoped to the authenticated learner. A goal or version owned by another learner is indistinguishable from a missing record. The generation endpoint is throttled separately and uses the project's standard error envelope.

`request_id` is a browser-generated UUID. Repeating the exact request returns the already-created version, allowing the review screen to retry safely without duplicate versions.

## Version lifecycle

1. Generation validates the entire provider response before opening the persistence transaction.
2. Django creates a `DRAFT` version and its milestones, activities, evidence, resource-search intents, exercises, and rubrics atomically.
3. A newer draft marks an older unapproved draft `SUPERSEDED`; an active published version is unchanged.
4. “Use this plan” marks the selected version `PUBLISHED`, supersedes the previous active version, updates the plan's active pointer, and marks the goal `PLANNED`.
5. All versions remain available for inspection and reactivation.

Provider or persistence failure leaves no partial version or nested curriculum records. Plan title, summary, duration, outcomes, provider metadata, goal snapshot, base version, and learner change note live on each version so history remains meaningful.

## Browser flow

The onboarding completion action first saves the authoritative learner-corrected snapshot. Only a successful save with a goal ID can navigate to `/journey/review`. If account access is required, the pending handoff resumes after sign-up or sign-in.

The review screen shows the complete route, retained versions, evidence, exercises, rubrics, and resource-search purposes. Regeneration accepts an optional change note and preserves the exact failed request for retry. Activation is always explicit. The learner remains on the review screen after activation; journey navigation belongs to Task 9.

## Resource handoff

Generated activities store resource-search intents, not URLs. No `Resource` record is created during generation. Task 11 will search for real candidates, verify their availability and quality, and then attach vetted resources to activities.
