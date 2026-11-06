# Adaptive lessons and resource panels

Task 10 expands an activity brief into a saved, activity-specific lesson. The activity brief,
evidence, exercises, navigation, and explicit progress controls remain available while the lesson
is being prepared. Opening an activity does not start it or change progress.

## Lesson lifecycle

`POST /api/v1/goals/{goal_id}/journey/activities/{activity_id}/lesson/generate/` accepts a strict
`request_id` UUID and returns the refreshed activity response. It is authenticated, throttled, and
limited to activities in the goal's active published plan version. A lesson is generated only when
`Activity.lesson_content` is empty. The first validated result is authoritative, and every later
call returns that saved lesson without invoking a provider again. Task 10 intentionally has no
regeneration operation.

The browser creates one request ID when it first opens an activity with no lesson. React Strict
Mode and repeated renders reuse the same in-flight request. A failed request leaves the action
brief and progress actions usable; “Try the same request again” sends the exact same request ID.

The lesson contract is a versioned Pydantic Structured Output with an introduction, one to six
ordered sections, optional steps and checkpoints, takeaways, and a next action. Unknown fields,
blank required text, oversized collections, and URLs are rejected. Validated content is rendered
to Markdown on the server and saved with its schema version, generation request ID, timestamp,
and non-sensitive provider metadata. Provider or persistence failure leaves the activity unchanged.

## Adaptive structure

The provider receives only the saved goal context, active plan and milestone, activity brief,
expected evidence, exercises, starting point, preferences, time, and constraints. It adapts the
shape to the activity rather than turning every task into a chapter:

- Lessons explain the essential concept, a small example, and a comprehension checkpoint.
- Practice gives just-in-time teaching, a guided pass, and an independent attempt.
- Projects cover setup, implementation checkpoints, troubleshooting, and completion checks.
- Assessments provide review and self-check guidance without revealing answers.

Bounded tasks stay concise. Deeper foundations are included only when the learner's starting point
and the activity objective require them. Lessons must not invent current prices, availability,
citations, or URLs.

## Providers and configuration

Local development uses the explicit deterministic demo provider:

```env
LESSON_GENERATION_PROVIDER=deterministic
LESSON_MODEL=gpt-6-sol
LESSON_REASONING_EFFORT=medium
LESSON_TIMEOUT_SECONDS=60
LESSON_MAX_OUTPUT_TOKENS=6000
LESSON_GENERATION_THROTTLE=20/hour
```

Demo mode is predictable scaffolding and is not represented as AI generation. Set
`LESSON_GENERATION_PROVIDER=openai` to use the server-side `OPENAI_API_KEY`. OpenAI mode uses the
Responses API, Pydantic Structured Outputs, `store=False`, and does not silently fall back to demo
mode. Malformed structured output is retried once. Refusals, incomplete responses, timeouts, rate
limits, configuration failures, and upstream failures return stable recoverable API errors.

Logs include provider, model, duration, request ID, activity ID, and an error category. They exclude
the learner context and lesson content.

## Verified resource boundary

Activity responses include only `Resource` records whose status is `VERIFIED`, ordered by their
saved position. Each learner-facing resource includes its title, source, description, URL, and
verification timestamp. Pending, rejected, and unavailable records are filtered before
serialization. When none are verified, the resource panel says that sources are still being
curated.

Task 10 never searches for URLs or creates resource records. Task 11 owns retrieval, identity and
availability checks, relevance filtering, and attachment of verified resources to activities.
