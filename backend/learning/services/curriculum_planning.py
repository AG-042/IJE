"""Atomic persistence and lifecycle operations for curriculum versions."""

from django.db import transaction
from django.db.models import Max, Prefetch
from django.utils import timezone

from ..models import Activity, CurriculumPlan, Exercise, Goal, Milestone, PlanVersion
from .curriculum_generation import get_curriculum_generation_provider


class GoalNotReadyError(Exception):
    pass


class CurriculumVersionNotFoundError(Exception):
    pass


def goal_generation_snapshot(goal):
    constraints = goal.constraints or {}
    if isinstance(constraints, dict):
        constraints = constraints.get("items", [])
    return {
        "desired_outcome": goal.desired_outcome,
        "skill_area": goal.skill_area,
        "starting_point": goal.starting_point or None,
        "time_available": goal.time_available or None,
        "preferred_approach": goal.preferred_approach or None,
        "constraints": constraints if isinstance(constraints, list) else [],
        "deadline": goal.deadline.isoformat() if goal.deadline else None,
    }


def _version_queryset():
    return PlanVersion.objects.select_related("plan", "base_version").prefetch_related(
        Prefetch(
            "milestones",
            queryset=Milestone.objects.prefetch_related(
                Prefetch(
                    "activities",
                    queryset=Activity.objects.prefetch_related("exercises"),
                )
            ),
        )
    )


def serialize_exercise(exercise):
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


def serialize_activity(activity):
    return {
        "id": str(activity.id),
        "key": activity.stable_key,
        "position": activity.position,
        "kind": activity.kind,
        "title": activity.title,
        "objective": activity.objective,
        "instructions": activity.instructions,
        "estimated_minutes": activity.estimated_minutes,
        "expected_evidence": activity.evidence_requirements,
        "resource_searches": activity.resource_search_intents,
        "exercises": [
            serialize_exercise(exercise) for exercise in activity.exercises.all()
        ],
    }


def serialize_version(version):
    return {
        "id": str(version.id),
        "version_number": version.version_number,
        "status": version.status,
        "title": version.title,
        "summary": version.summary,
        "estimated_duration_weeks": version.estimated_duration_weeks,
        "learning_outcomes": version.learning_outcomes,
        "schema_version": version.schema_version,
        "base_version_id": str(version.base_version_id)
        if version.base_version_id
        else None,
        "change_request": version.change_request or None,
        "created_at": version.created_at.isoformat(),
        "published_at": version.published_at.isoformat()
        if version.published_at
        else None,
        "milestones": [
            {
                "id": str(milestone.id),
                "key": milestone.stable_key,
                "position": milestone.position,
                "title": milestone.title,
                "objective": milestone.objective,
                "activities": [
                    serialize_activity(activity)
                    for activity in milestone.activities.all()
                ],
            }
            for milestone in version.milestones.all()
        ],
    }


def serialize_version_summary(version, active_version_id):
    return {
        "id": str(version.id),
        "version_number": version.version_number,
        "status": "active" if version.id == active_version_id else version.status,
        "title": version.title,
        "change_request": version.change_request or None,
        "created_at": version.created_at.isoformat(),
        "published_at": version.published_at.isoformat()
        if version.published_at
        else None,
    }


def serialize_curriculum(plan, selected_version):
    summaries = list(plan.versions.all())
    return {
        "goal_id": str(plan.goal_id),
        "plan": {
            "id": str(plan.id),
            "title": plan.title,
            "summary": plan.description,
            "active_version_id": str(plan.active_version_id)
            if plan.active_version_id
            else None,
            "selected_version": serialize_version(selected_version),
            "versions": [
                serialize_version_summary(version, plan.active_version_id)
                for version in summaries
            ],
        },
    }


def get_curriculum_for_goal(goal, version_id=None):
    try:
        plan = CurriculumPlan.objects.prefetch_related("versions").get(goal=goal)
    except CurriculumPlan.DoesNotExist:
        return None

    selected_id = version_id or plan.active_version_id
    if selected_id is None:
        selected = plan.versions.order_by("-version_number").first()
    else:
        selected = _version_queryset().filter(plan=plan, id=selected_id).first()
    if selected is None:
        raise CurriculumVersionNotFoundError("Curriculum version not found.")
    selected = _version_queryset().get(pk=selected.pk)
    plan = CurriculumPlan.objects.prefetch_related("versions").get(pk=plan.pk)
    return serialize_curriculum(plan, selected)


def _provider_base_version(version):
    if version is None:
        return None
    data = serialize_version(version)
    return {
        key: value
        for key, value in data.items()
        if key
        in {
            "title",
            "summary",
            "estimated_duration_weeks",
            "learning_outcomes",
            "schema_version",
            "milestones",
        }
    }


def _persist_draft(*, learner, plan, generated, request_id, goal_snapshot, base_version, change_request):
    draft = generated.draft
    next_number = (
        plan.versions.aggregate(value=Max("version_number"))["value"] or 0
    ) + 1
    plan.versions.filter(status=PlanVersion.Status.DRAFT).update(
        status=PlanVersion.Status.SUPERSEDED
    )
    version = PlanVersion.objects.create(
        learner=learner,
        plan=plan,
        version_number=next_number,
        status=PlanVersion.Status.DRAFT,
        title=draft.title,
        summary=draft.summary,
        estimated_duration_weeks=draft.estimated_duration_weeks,
        learning_outcomes=draft.learning_outcomes,
        change_summary=change_request,
        generation_request_id=request_id,
        provider_metadata=generated.provider_metadata,
        goal_snapshot=goal_snapshot,
        base_version=base_version,
        change_request=change_request,
        generation_context={"source": "onboarding_interpretation"},
        schema_version=draft.schema_version,
    )
    for milestone_data in draft.milestones:
        milestone = Milestone.objects.create(
            learner=learner,
            plan_version=version,
            stable_key=milestone_data.key,
            title=milestone_data.title,
            objective=milestone_data.objective,
            position=milestone_data.position,
        )
        for activity_data in milestone_data.activities:
            activity = Activity.objects.create(
                learner=learner,
                plan_version=version,
                milestone=milestone,
                stable_key=activity_data.key,
                title=activity_data.title,
                objective=activity_data.objective,
                kind=activity_data.kind,
                position=activity_data.position,
                instructions=activity_data.instructions,
                estimated_minutes=activity_data.estimated_minutes,
                evidence_requirements=[
                    item.model_dump(mode="json")
                    for item in activity_data.expected_evidence
                ],
                resource_search_intents=[
                    item.model_dump(mode="json")
                    for item in activity_data.resource_searches
                ],
            )
            for exercise_data in activity_data.exercises:
                Exercise.objects.create(
                    learner=learner,
                    activity=activity,
                    stable_key=exercise_data.key,
                    title=exercise_data.title,
                    instructions=exercise_data.instructions,
                    rubric=[
                        item.model_dump(mode="json")
                        for item in exercise_data.rubric
                    ],
                    evidence_keys=exercise_data.evidence_keys,
                    position=exercise_data.position,
                    max_attempts=exercise_data.max_attempts,
                )
    return version


def generate_curriculum_version(
    *,
    goal,
    request_id,
    base_version_id=None,
    change_request="",
    provider=None,
):
    if goal.status not in {Goal.Status.READY, Goal.Status.PLANNED}:
        raise GoalNotReadyError("Complete onboarding before generating a plan.")
    if not goal.desired_outcome or not goal.skill_area:
        raise GoalNotReadyError("The saved goal interpretation is incomplete.")

    existing = _version_queryset().filter(
        learner=goal.learner,
        generation_request_id=request_id,
        plan__goal=goal,
    ).first()
    if existing:
        plan = CurriculumPlan.objects.prefetch_related("versions").get(
            pk=existing.plan_id
        )
        return serialize_curriculum(plan, existing), False

    base_version = None
    if base_version_id:
        base_version = _version_queryset().filter(
            id=base_version_id,
            plan__goal=goal,
            learner=goal.learner,
        ).first()
        if base_version is None:
            raise CurriculumVersionNotFoundError("Base version not found.")

    snapshot = goal_generation_snapshot(goal)
    provider = provider or get_curriculum_generation_provider()
    generated = provider.generate(
        goal_id=str(goal.id),
        goal_snapshot=snapshot,
        base_version=_provider_base_version(base_version),
        change_request=change_request,
    )

    with transaction.atomic():
        locked_goal = Goal.objects.select_for_update().get(pk=goal.pk)
        existing = _version_queryset().filter(
            learner=locked_goal.learner,
            generation_request_id=request_id,
            plan__goal=locked_goal,
        ).first()
        if existing:
            plan = CurriculumPlan.objects.prefetch_related("versions").get(
                pk=existing.plan_id
            )
            return serialize_curriculum(plan, existing), False

        plan, _ = CurriculumPlan.objects.get_or_create(
            learner=locked_goal.learner,
            goal=locked_goal,
            defaults={"title": generated.draft.title, "description": generated.draft.summary},
        )
        plan = CurriculumPlan.objects.select_for_update().get(pk=plan.pk)
        version = _persist_draft(
            learner=locked_goal.learner,
            plan=plan,
            generated=generated,
            request_id=request_id,
            goal_snapshot=snapshot,
            base_version=base_version,
            change_request=change_request,
        )

    version = _version_queryset().get(pk=version.pk)
    plan = CurriculumPlan.objects.prefetch_related("versions").get(pk=plan.pk)
    return serialize_curriculum(plan, version), True


def activate_curriculum_version(*, goal, version_id):
    with transaction.atomic():
        try:
            plan = CurriculumPlan.objects.select_for_update().get(goal=goal)
        except CurriculumPlan.DoesNotExist as error:
            raise CurriculumVersionNotFoundError("Curriculum not found.") from error
        try:
            selected = PlanVersion.objects.select_for_update().get(
                id=version_id,
                plan=plan,
                learner=goal.learner,
            )
        except PlanVersion.DoesNotExist as error:
            raise CurriculumVersionNotFoundError(
                "Curriculum version not found."
            ) from error

        if plan.active_version_id and plan.active_version_id != selected.id:
            PlanVersion.objects.filter(id=plan.active_version_id).update(
                status=PlanVersion.Status.SUPERSEDED
            )
        selected.status = PlanVersion.Status.PUBLISHED
        if selected.published_at is None:
            selected.published_at = timezone.now()
        selected.save(update_fields=("status", "published_at", "updated_at"))
        plan.active_version = selected
        plan.title = selected.title
        plan.description = selected.summary
        plan.save(
            update_fields=("active_version", "title", "description", "updated_at")
        )
        goal.status = Goal.Status.PLANNED
        goal.save(update_fields=("status", "updated_at"))

    selected = _version_queryset().get(pk=selected.pk)
    plan = CurriculumPlan.objects.prefetch_related("versions").get(pk=plan.pk)
    return serialize_curriculum(plan, selected)
