"""Validated contract for generated curriculum drafts.

The models in this module describe provider output before it is persisted. They
intentionally contain resource search intents rather than unverified URLs.
"""

from collections.abc import Mapping
from typing import Annotated, Any, Literal

from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator
from pydantic_core import PydanticCustomError


CURRICULUM_SCHEMA_VERSION = "1.0"
MAX_MILESTONES = 8
MAX_ACTIVITIES = 40

StableKey = Annotated[
    str,
    Field(
        min_length=2,
        max_length=80,
        pattern=r"^[a-z0-9]+(?:[-_][a-z0-9]+)*$",
    ),
]
ShortText = Annotated[str, Field(min_length=1, max_length=200)]
Paragraph = Annotated[str, Field(min_length=1, max_length=2000)]
CriterionText = Annotated[str, Field(min_length=1, max_length=500)]

ActivityKind = Literal["lesson", "practice", "project", "assessment"]
EvidenceKind = Literal[
    "artifact",
    "demonstration",
    "reflection",
    "quiz",
    "completion",
]
ResourceFormat = Literal[
    "article",
    "video",
    "documentation",
    "course",
    "book",
    "tool",
    "interactive",
    "other",
]


class CurriculumSchemaModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class ExpectedEvidence(CurriculumSchemaModel):
    key: StableKey
    kind: EvidenceKind
    description: CriterionText
    success_criteria: list[CriterionText] = Field(min_length=1, max_length=6)


class ResourceSearchIntent(CurriculumSchemaModel):
    key: StableKey
    position: int = Field(ge=1)
    title: ShortText
    purpose: CriterionText
    search_query: Annotated[str, Field(min_length=3, max_length=300)]
    preferred_formats: list[ResourceFormat] = Field(min_length=1, max_length=4)
    selection_criteria: list[CriterionText] = Field(min_length=1, max_length=5)


class RubricCriterion(CurriculumSchemaModel):
    key: StableKey
    label: ShortText
    description: CriterionText
    evidence_key: StableKey
    weight_percent: int = Field(ge=1, le=100)


class CurriculumExercise(CurriculumSchemaModel):
    key: StableKey
    position: int = Field(ge=1)
    title: ShortText
    instructions: Paragraph
    evidence_keys: list[StableKey] = Field(min_length=1, max_length=6)
    rubric: list[RubricCriterion] = Field(min_length=1, max_length=8)
    max_attempts: int | None = Field(ge=1, le=20)

    @model_validator(mode="after")
    def validate_rubric_relationships(self):
        if len(set(self.evidence_keys)) != len(self.evidence_keys):
            raise PydanticCustomError(
                "duplicate_evidence_reference",
                "Exercise evidence references must be unique.",
            )

        rubric_keys = [criterion.key for criterion in self.rubric]
        if len(set(rubric_keys)) != len(rubric_keys):
            raise PydanticCustomError(
                "duplicate_rubric_key",
                "Rubric criterion keys must be unique within an exercise.",
            )

        referenced_evidence = {criterion.evidence_key for criterion in self.rubric}
        unknown = referenced_evidence.difference(self.evidence_keys)
        if unknown:
            raise PydanticCustomError(
                "invalid_evidence_reference",
                "Rubric criteria must reference evidence declared by the exercise.",
            )

        uncovered = set(self.evidence_keys).difference(referenced_evidence)
        if uncovered:
            raise PydanticCustomError(
                "uncovered_evidence",
                "Every exercise evidence reference must have a rubric criterion.",
            )

        if sum(criterion.weight_percent for criterion in self.rubric) != 100:
            raise PydanticCustomError(
                "invalid_rubric_weight",
                "Rubric criterion weights must total 100 percent.",
            )
        return self


def _validate_ordered_positions(items, label):
    positions = [item.position for item in items]
    if positions != list(range(1, len(items) + 1)):
        raise PydanticCustomError(
            "invalid_position_sequence",
            f"{label} positions must be ordered contiguously from 1.",
        )


class CurriculumActivity(CurriculumSchemaModel):
    key: StableKey
    position: int = Field(ge=1)
    kind: ActivityKind
    title: ShortText
    objective: Paragraph
    instructions: Paragraph
    estimated_minutes: int = Field(ge=5, le=480)
    expected_evidence: list[ExpectedEvidence] = Field(min_length=1, max_length=8)
    resource_searches: list[ResourceSearchIntent] = Field(max_length=5)
    exercises: list[CurriculumExercise] = Field(max_length=3)

    @model_validator(mode="after")
    def validate_activity_relationships(self):
        if self.kind in {"practice", "project", "assessment"} and not self.exercises:
            raise PydanticCustomError(
                "missing_exercise",
                "Practice, project, and assessment activities require an exercise.",
            )

        _validate_ordered_positions(self.resource_searches, "Resource search")
        _validate_ordered_positions(self.exercises, "Exercise")

        evidence_keys = {evidence.key for evidence in self.expected_evidence}
        if len(evidence_keys) != len(self.expected_evidence):
            raise PydanticCustomError(
                "duplicate_evidence_key",
                "Expected evidence keys must be unique within an activity.",
            )

        for exercise in self.exercises:
            if not set(exercise.evidence_keys).issubset(evidence_keys):
                raise PydanticCustomError(
                    "invalid_evidence_reference",
                    "Exercises must reference evidence declared by the same activity.",
                )
        return self


class CurriculumMilestone(CurriculumSchemaModel):
    key: StableKey
    position: int = Field(ge=1)
    title: ShortText
    objective: Paragraph
    activities: list[CurriculumActivity] = Field(min_length=1, max_length=MAX_ACTIVITIES)


class CurriculumPlanDraft(CurriculumSchemaModel):
    schema_version: Literal[CURRICULUM_SCHEMA_VERSION]
    title: ShortText
    summary: Paragraph
    estimated_duration_weeks: int = Field(ge=1, le=52)
    learning_outcomes: list[CriterionText] = Field(min_length=1, max_length=8)
    milestones: list[CurriculumMilestone] = Field(
        min_length=1,
        max_length=MAX_MILESTONES,
    )

    @model_validator(mode="after")
    def validate_journey_relationships(self):
        _validate_ordered_positions(self.milestones, "Milestone")

        activities = [
            activity
            for milestone in self.milestones
            for activity in milestone.activities
        ]
        if len(activities) > MAX_ACTIVITIES:
            raise PydanticCustomError(
                "too_many_activities",
                f"A curriculum may contain at most {MAX_ACTIVITIES} activities.",
            )
        _validate_ordered_positions(activities, "Activity")

        keyed_items = []
        for milestone in self.milestones:
            keyed_items.append(milestone)
            for activity in milestone.activities:
                keyed_items.append(activity)
                keyed_items.extend(activity.expected_evidence)
                keyed_items.extend(activity.resource_searches)
                for exercise in activity.exercises:
                    keyed_items.append(exercise)
                    keyed_items.extend(exercise.rubric)

        keys = [item.key for item in keyed_items]
        if len(set(keys)) != len(keys):
            raise PydanticCustomError(
                "duplicate_stable_key",
                "Stable keys must be unique throughout the curriculum.",
            )
        return self


class CurriculumValidationIssue(CurriculumSchemaModel):
    path: str
    code: str
    message: str


class CurriculumValidationError(Exception):
    code = "invalid_curriculum"
    detail = "The generated curriculum is incomplete or inconsistent."
    retryable = True

    def __init__(self, issues):
        self.issues = tuple(issues)
        super().__init__(self.detail)

    def as_dict(self):
        return {
            "code": self.code,
            "detail": self.detail,
            "retryable": self.retryable,
            "issues": [issue.model_dump(mode="json") for issue in self.issues],
        }


def _issue_path(location):
    path = "$"
    for part in location:
        if isinstance(part, int):
            path += f"[{part}]"
        else:
            path += f".{part}"
    return path


def validate_curriculum_payload(payload: Mapping[str, Any]) -> CurriculumPlanDraft:
    """Validate provider output and expose safe, retryable validation details."""

    try:
        return CurriculumPlanDraft.model_validate(payload)
    except ValidationError as error:
        issues = [
            CurriculumValidationIssue(
                path=_issue_path(issue["loc"]),
                code=issue["type"],
                message=issue["msg"],
            )
            for issue in error.errors(
                include_url=False,
                include_context=False,
                include_input=False,
            )
        ]
        raise CurriculumValidationError(issues) from error
