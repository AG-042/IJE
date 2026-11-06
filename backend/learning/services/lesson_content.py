"""Activity lesson context, generation, and atomic persistence."""

from django.db import transaction
from django.utils import timezone

from ..models import Activity, CurriculumPlan, PlanVersion
from .journey_workspace import (
    JourneyActivityNotFoundError,
    JourneyNotReadyError,
    get_journey_activity,
)
from .lesson_generation import get_lesson_generation_provider, render_lesson_markdown


def _active_activity(goal, activity_id):
    plan = (
        CurriculumPlan.objects.select_related("active_version")
        .filter(goal=goal, learner=goal.learner)
        .first()
    )
    if (
        plan is None
        or plan.active_version_id is None
        or plan.active_version.status != PlanVersion.Status.PUBLISHED
    ):
        raise JourneyNotReadyError("Activate a game plan before opening the journey.")
    activity = (
        Activity.objects.select_related("milestone", "plan_version")
        .prefetch_related("exercises")
        .filter(
            id=activity_id,
            learner=goal.learner,
            plan_version_id=plan.active_version_id,
        )
        .first()
    )
    if activity is None:
        raise JourneyActivityNotFoundError("Activity not found.")
    return plan, activity


def lesson_generation_context(goal, plan, activity):
    constraints = goal.constraints or {}
    if isinstance(constraints, dict):
        constraints = constraints.get("items", [])
    return {
        "learner_context": {
            "desired_outcome": goal.desired_outcome,
            "skill_area": goal.skill_area,
            "starting_point": goal.starting_point or None,
            "time_available": goal.time_available or None,
            "preferred_approach": goal.preferred_approach or None,
            "constraints": constraints if isinstance(constraints, list) else [],
        },
        "journey": {
            "title": activity.plan_version.title,
            "summary": activity.plan_version.summary,
            "learning_outcomes": activity.plan_version.learning_outcomes,
        },
        "milestone": {
            "title": activity.milestone.title,
            "objective": activity.milestone.objective,
        },
        "activity": {
            "title": activity.title,
            "kind": activity.kind,
            "objective": activity.objective,
            "instructions": activity.instructions,
            "estimated_minutes": activity.estimated_minutes,
            "expected_evidence": activity.evidence_requirements,
            "exercises": [
                {
                    "title": exercise.title,
                    "instructions": exercise.instructions,
                    "rubric": exercise.rubric,
                }
                for exercise in activity.exercises.all()
            ],
        },
    }


def generate_activity_lesson(*, goal, activity_id, request_id, provider=None):
    plan, activity = _active_activity(goal, activity_id)
    if activity.lesson_content:
        return get_journey_activity(goal, activity.id), False

    provider = provider or get_lesson_generation_provider()
    result = provider.generate(
        activity_id=str(activity.id),
        context=lesson_generation_context(goal, plan, activity),
        request_id=str(request_id),
    )
    markdown = render_lesson_markdown(result.draft)

    with transaction.atomic():
        locked = Activity.objects.select_for_update().get(id=activity.id)
        created = not bool(locked.lesson_content)
        if created:
            locked.lesson_content = markdown
            locked.lesson_generation_request_id = request_id
            locked.lesson_schema_version = result.draft.schema_version
            locked.lesson_provider_metadata = result.provider_metadata
            locked.lesson_generated_at = timezone.now()
            locked.save(
                update_fields=(
                    "lesson_content",
                    "lesson_generation_request_id",
                    "lesson_schema_version",
                    "lesson_provider_metadata",
                    "lesson_generated_at",
                    "updated_at",
                )
            )
    return get_journey_activity(goal, activity.id), created
