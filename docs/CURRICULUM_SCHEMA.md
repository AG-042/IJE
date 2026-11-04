# Curriculum generation contract

Task 7 defines the validated boundary between curriculum generation and
persistence. Generated content must validate as `CurriculumPlanDraft` before
Task 8 may create or version any database records.

## Journey structure

The contract is versioned as `1.0` and nests relationships in the order a
learner follows them:

```text
CurriculumPlanDraft
└── milestones
    └── activities
        ├── expected_evidence
        ├── resource_searches
        └── exercises
            └── rubric
```

A plan includes a title, summary, estimated duration, learning outcomes, and
one to eight milestones. Milestone positions and the global activity sequence
are one-based and contiguous. A plan may contain at most 40 activities.

Activities use the same `lesson`, `practice`, `project`, and `assessment` kinds
as the persisted domain model. Every activity declares expected evidence.
Practice, project, and assessment activities also require at least one
exercise.

## Evidence and rubrics

Expected evidence is structured around a stable key, evidence kind,
description, and observable success criteria. Exercises list the evidence keys
they are intended to produce. Each rubric criterion must reference one of those
keys, every exercise evidence key must be covered, and the rubric weights must
total 100 percent.

Stable keys are unique throughout a journey. This allows later generation,
persistence, feedback, and competency work to refer to an item without relying
on editable display text.

## Resource handoff

The generator supplies resource search intents, not URLs. Each intent states
the learning purpose, search query, preferred formats, and selection criteria.
This prevents unverified generated links from becoming learner-facing
resources. Task 11 will resolve these intents, verify real resources, and then
create the persisted `Resource` records.

## Validation interface

Use the shared service before saving provider output:

```python
from learning.services import validate_curriculum_payload

curriculum = validate_curriculum_payload(provider_output)
```

The function returns a `CurriculumPlanDraft`. Invalid output raises
`CurriculumValidationError`, whose `as_dict()` result is safe to return from a
future generation endpoint:

```json
{
  "code": "invalid_curriculum",
  "detail": "The generated curriculum is incomplete or inconsistent.",
  "retryable": true,
  "issues": [
    {
      "path": "$.milestones[0].activities[1]",
      "code": "missing_exercise",
      "message": "Practice, project, and assessment activities require an exercise."
    }
  ]
}
```

Issues contain only validation metadata. The rejected provider payload is not
copied into the exception, logs, or error response.

`CurriculumPlanDraft.model_json_schema()` produces the strict JSON Schema Task
8 should pass to Structured Outputs. Every object rejects extra properties and
every property is required; nullable fields such as `max_attempts` must be
present with `null` when unknown.
