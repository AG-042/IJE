"""Summaries for a learner's complete goal and journey library."""

from django.db.models import Prefetch

from ..models import Activity, ActivityProgress, Goal, PlanVersion


def _progress_summary(version, learner):
    activities = list(version.activities.all())
    completed = 0
    last_accessed_at = None
    for activity in activities:
        records = getattr(activity, "learner_progress", [])
        progress = records[0] if records else None
        if progress and progress.status == ActivityProgress.Status.COMPLETED:
            completed += 1
        if progress and progress.last_accessed_at:
            if last_accessed_at is None or progress.last_accessed_at > last_accessed_at:
                last_accessed_at = progress.last_accessed_at

    total = len(activities)
    return {
        "completed_activities": completed,
        "total_activities": total,
        "percent_complete": round((completed / total) * 100) if total else 0,
        "is_complete": total > 0 and completed == total,
        "last_accessed_at": last_accessed_at.isoformat() if last_accessed_at else None,
    }


def list_goal_library(learner):
    progress = ActivityProgress.objects.filter(learner=learner).order_by(
        "-last_accessed_at"
    )
    activities = Activity.objects.order_by("position").prefetch_related(
        Prefetch("progress_records", queryset=progress, to_attr="learner_progress")
    )
    goals = (
        Goal.objects.filter(learner=learner)
        .select_related("curriculum_plan__active_version")
        .prefetch_related(
            Prefetch(
                "curriculum_plan__active_version__activities",
                queryset=activities,
            )
        )
        .order_by("-updated_at", "-created_at")
    )

    summaries = []
    for goal in goals:
        plan = getattr(goal, "curriculum_plan", None)
        version = plan.active_version if plan else None
        journey = None
        if version and version.status == PlanVersion.Status.PUBLISHED:
            journey = {
                "plan_id": str(plan.id),
                "version_id": str(version.id),
                "title": version.title or plan.title,
                "summary": version.summary,
                "progress": _progress_summary(version, learner),
            }
        summaries.append(
            {
                "goal_id": str(goal.id),
                "title": goal.title,
                "description": goal.description,
                "skill_area": goal.skill_area,
                "status": goal.status,
                "created_at": goal.created_at.isoformat(),
                "updated_at": goal.updated_at.isoformat(),
                "journey": journey,
            }
        )
    return {"goals": summaries}
