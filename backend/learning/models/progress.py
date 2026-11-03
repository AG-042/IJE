from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q

from .common import LearnerOwnedModel, validate_learner_matches
from .curriculum import Activity, PlanVersion
from .practice import Submission


class ActivityProgress(LearnerOwnedModel):
    class Status(models.TextChoices):
        NOT_STARTED = "not_started", "Not started"
        IN_PROGRESS = "in_progress", "In progress"
        COMPLETED = "completed", "Completed"

    activity = models.ForeignKey(
        Activity,
        on_delete=models.CASCADE,
        related_name="progress_records",
    )
    status = models.CharField(
        max_length=20,
        choices=Status,
        default=Status.NOT_STARTED,
    )
    percent_complete = models.PositiveSmallIntegerField(default=0)
    started_at = models.DateTimeField(null=True, blank=True)
    completed_at = models.DateTimeField(null=True, blank=True)
    last_accessed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        constraints = [
            models.UniqueConstraint(
                fields=("learner", "activity"),
                name="unique_activity_progress_per_learner",
            ),
            models.CheckConstraint(
                condition=Q(percent_complete__gte=0) & Q(percent_complete__lte=100),
                name="activity_progress_between_0_and_100",
            ),
        ]

    def clean(self):
        super().clean()
        validate_learner_matches(self, "activity")

    def __str__(self):
        return f"{self.activity}: {self.get_status_display()}"


class Competency(LearnerOwnedModel):
    plan_version = models.ForeignKey(
        PlanVersion,
        on_delete=models.CASCADE,
        related_name="competencies",
    )
    name = models.CharField(max_length=200)
    description = models.TextField()
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ("position",)
        constraints = [
            models.UniqueConstraint(
                fields=("plan_version", "name"),
                name="unique_competency_name_per_version",
            )
        ]

    def clean(self):
        super().clean()
        validate_learner_matches(self, "plan_version")

    def __str__(self):
        return self.name


class CompetencyEvidence(LearnerOwnedModel):
    class Kind(models.TextChoices):
        PRACTICE = "practice", "Practice"
        PROJECT = "project", "Project"
        ASSESSMENT = "assessment", "Assessment"
        OBSERVATION = "observation", "Observation"

    competency = models.ForeignKey(
        Competency,
        on_delete=models.CASCADE,
        related_name="evidence",
    )
    activity = models.ForeignKey(
        Activity,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="competency_evidence",
    )
    submission = models.ForeignKey(
        Submission,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="competency_evidence",
    )
    kind = models.CharField(max_length=20, choices=Kind)
    description = models.TextField()
    strength = models.PositiveSmallIntegerField(null=True, blank=True)

    class Meta:
        ordering = ("-created_at",)
        constraints = [
            models.CheckConstraint(
                condition=Q(activity__isnull=False) | Q(submission__isnull=False),
                name="competency_evidence_has_source",
            ),
            models.CheckConstraint(
                condition=Q(strength__isnull=True)
                | (Q(strength__gte=0) & Q(strength__lte=100)),
                name="competency_evidence_strength_between_0_and_100",
            ),
        ]

    def clean(self):
        super().clean()
        validate_learner_matches(self, "competency", "activity", "submission")
        if not self.activity_id and not self.submission_id:
            raise ValidationError(
                "Competency evidence must reference an activity or submission."
            )
        if (
            self.activity_id
            and self.activity.plan_version_id != self.competency.plan_version_id
        ):
            raise ValidationError(
                {"activity": "The activity must belong to the competency plan version."}
            )
        if (
            self.submission_id
            and self.submission.exercise.activity.plan_version_id
            != self.competency.plan_version_id
        ):
            raise ValidationError(
                {
                    "submission": (
                        "The submission must belong to the competency plan version."
                    )
                }
            )

    def __str__(self):
        return f"Evidence for {self.competency}"
