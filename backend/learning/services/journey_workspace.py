"""Read and update the learner's active journey workspace."""

from django.conf import settings
from django.db import transaction
from django.db.models import Prefetch
from django.utils import timezone

from .screenshot_feedback import pilot_exercise
from .lesson_coach import coach_track

from ..models import (
    Activity,
    ActivityProgress,
    CurriculumPlan,
    Exercise,
    Milestone,
    PlanVersion,
    Resource,
)


class JourneyNotReadyError(Exception):
    """Raised when a goal does not have an active published journey."""


class JourneyActivityNotFoundError(Exception):
    """Raised when an activity is not part of the active journey."""


def _active_plan(goal):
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
    return plan


def _active_version(plan):
    return (
        PlanVersion.objects.filter(id=plan.active_version_id, learner=plan.learner)
        .prefetch_related(
            Prefetch(
                "milestones",
                queryset=Milestone.objects.order_by("position").prefetch_related(
                    Prefetch(
                        "activities",
                        queryset=Activity.objects.order_by("position").prefetch_related(
                            Prefetch(
                                "exercises",
                                queryset=Exercise.objects.order_by("position"),
                            ),
                            Prefetch(
                                "resources",
                                queryset=Resource.objects.filter(
                                    verification_status=Resource.VerificationStatus.VERIFIED
                                ).order_by("position", "created_at"),
                                to_attr="verified_resources",
                            ),
                        ),
                    )
                ),
            )
        )
        .get()
    )


def _ordered_activities(version):
    return [
        activity
        for milestone in version.milestones.all()
        for activity in milestone.activities.all()
    ]


def _progress_context(version, learner):
    activities = _ordered_activities(version)
    records = {
        record.activity_id: record
        for record in ActivityProgress.objects.filter(
            learner=learner,
            activity__plan_version=version,
        )
    }
    in_progress = [
        record
        for record in records.values()
        if record.status == ActivityProgress.Status.IN_PROGRESS
    ]
    if in_progress:
        current_id = max(
            in_progress,
            key=lambda record: (
                record.last_accessed_at or record.started_at or record.created_at,
                record.created_at,
            ),
        ).activity_id
    else:
        current_id = next(
            (
                activity.id
                for activity in activities
                if records.get(activity.id) is None
                or records[activity.id].status != ActivityProgress.Status.COMPLETED
            ),
            None,
        )

    completed = sum(
        1
        for activity in activities
        if records.get(activity.id)
        and records[activity.id].status == ActivityProgress.Status.COMPLETED
    )
    total = len(activities)
    return activities, records, current_id, {
        "completed_activities": completed,
        "total_activities": total,
        "percent_complete": round((completed / total) * 100) if total else 0,
        "is_complete": total > 0 and completed == total,
        "current_activity_id": str(current_id) if current_id else None,
    }


def _serialize_progress(activity, records, current_id):
    record = records.get(activity.id)
    return {
        "status": record.status if record else ActivityProgress.Status.NOT_STARTED,
        "percent_complete": record.percent_complete if record else 0,
        "is_current": activity.id == current_id,
        "started_at": record.started_at.isoformat() if record and record.started_at else None,
        "completed_at": (
            record.completed_at.isoformat() if record and record.completed_at else None
        ),
    }


def _serialize_exercise(exercise):
    return {
        "id": str(exercise.id),
        "key": exercise.stable_key,
        "position": exercise.position,
        "title": exercise.title,
        "instructions": exercise.instructions,
        "evidence_keys": exercise.evidence_keys,
        "rubric": exercise.rubric,
        "max_attempts": exercise.max_attempts,
    }


def _serialize_resource(resource):
    return {
        "id": str(resource.id),
        "title": resource.title,
        "url": resource.url,
        "source_name": resource.source_name,
        "description": resource.description,
        "position": resource.position,
        "verified_at": (
            resource.verified_at.isoformat() if resource.verified_at else None
        ),
    }


def _serialize_activity(activity, records, current_id, *, detailed=False):
    payload = {
        "id": str(activity.id),
        "key": activity.stable_key,
        "position": activity.position,
        "kind": activity.kind,
        "title": activity.title,
        "objective": activity.objective,
        "estimated_minutes": activity.estimated_minutes,
        "progress": _serialize_progress(activity, records, current_id),
    }
    if detailed:
        payload.update(
            {
                "instructions": activity.instructions,
                "lesson_coach": settings.LESSON_COACH_ENABLED and bool(coach_track(activity.plan_version.plan.goal)),
                "screenshot_feedback": pilot_exercise(activity) is not None,
                "expected_evidence": activity.evidence_requirements,
                "exercises": [
                    _serialize_exercise(exercise)
                    for exercise in activity.exercises.all()
                ],
                "lesson": {
                    "available": bool(activity.lesson_content),
                    "content": activity.lesson_content or None,
                    "schema_version": activity.lesson_schema_version or None,
                    "generated_at": (
                        activity.lesson_generated_at.isoformat()
                        if activity.lesson_generated_at
                        else None
                    ),
                },
                "resources": [
                    _serialize_resource(resource)
                    for resource in activity.verified_resources
                ],
            }
        )
    return payload


def _journey_header(plan, version, summary):
    return {
        "plan_id": str(plan.id),
        "version_id": str(version.id),
        "version_number": version.version_number,
        "title": version.title,
        "summary": version.summary,
        "estimated_duration_weeks": version.estimated_duration_weeks,
        "learning_outcomes": version.learning_outcomes,
        "progress": summary,
    }


def get_journey(goal):
    plan = _active_plan(goal)
    version = _active_version(plan)
    _, records, current_id, summary = _progress_context(version, goal.learner)
    journey = _journey_header(plan, version, summary)
    journey["milestones"] = [
        {
            "id": str(milestone.id),
            "key": milestone.stable_key,
            "position": milestone.position,
            "title": milestone.title,
            "objective": milestone.objective,
            "activities": [
                _serialize_activity(activity, records, current_id)
                for activity in milestone.activities.all()
            ],
        }
        for milestone in version.milestones.all()
    ]
    return {"goal_id": str(goal.id), "journey": journey}


def get_journey_activity(goal, activity_id):
    plan = _active_plan(goal)
    version = _active_version(plan)
    activities, records, current_id, summary = _progress_context(version, goal.learner)
    try:
        index = next(i for i, activity in enumerate(activities) if activity.id == activity_id)
    except StopIteration as error:
        raise JourneyActivityNotFoundError("Activity not found.") from error

    activity = activities[index]
    milestone = activity.milestone
    return {
        "goal_id": str(goal.id),
        "journey": _journey_header(plan, version, summary),
        "milestone": {
            "id": str(milestone.id),
            "key": milestone.stable_key,
            "position": milestone.position,
            "title": milestone.title,
            "objective": milestone.objective,
        },
        "activity": _serialize_activity(
            activity,
            records,
            current_id,
            detailed=True,
        ),
        "navigation": {
            "previous_activity_id": str(activities[index - 1].id) if index else None,
            "next_activity_id": (
                str(activities[index + 1].id) if index + 1 < len(activities) else None
            ),
            "activity_number": index + 1,
            "total_activities": len(activities),
        },
    }


@transaction.atomic
def update_activity_progress(*, goal, activity_id, action):
    plan = _active_plan(goal)
    activity = (
        Activity.objects.select_for_update()
        .filter(
            id=activity_id,
            learner=goal.learner,
            plan_version_id=plan.active_version_id,
        )
        .first()
    )
    if activity is None:
        raise JourneyActivityNotFoundError("Activity not found.")

    now = timezone.now()
    progress, _ = ActivityProgress.objects.select_for_update().get_or_create(
        learner=goal.learner,
        activity=activity,
    )
    if progress.status != ActivityProgress.Status.COMPLETED:
        if progress.started_at is None:
            progress.started_at = now
        if action == "start":
            progress.status = ActivityProgress.Status.IN_PROGRESS
        else:
            progress.status = ActivityProgress.Status.COMPLETED
            progress.percent_complete = 100
            progress.completed_at = now
        progress.last_accessed_at = now
        progress.save(
            update_fields=(
                "status",
                "percent_complete",
                "started_at",
                "completed_at",
                "last_accessed_at",
                "updated_at",
            )
        )
    return get_journey_activity(goal, activity.id)
