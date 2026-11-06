from django.core.exceptions import ValidationError
from django.db import models
from django.db.models import Q

from .common import LearnerOwnedModel, validate_learner_matches
from .goals import Goal


class CurriculumPlan(LearnerOwnedModel):
    goal = models.OneToOneField(
        Goal,
        on_delete=models.CASCADE,
        related_name="curriculum_plan",
    )
    title = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    active_version = models.OneToOneField(
        "PlanVersion",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="active_for_plan",
    )

    def clean(self):
        super().clean()
        validate_learner_matches(self, "goal", "active_version")
        if self.active_version_id and self.active_version.plan_id != self.id:
            raise ValidationError(
                {"active_version": "The active version must belong to this plan."}
            )

    def __str__(self):
        return self.title


class PlanVersion(LearnerOwnedModel):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PUBLISHED = "published", "Published"
        SUPERSEDED = "superseded", "Superseded"

    plan = models.ForeignKey(
        CurriculumPlan,
        on_delete=models.CASCADE,
        related_name="versions",
    )
    version_number = models.PositiveIntegerField()
    status = models.CharField(max_length=20, choices=Status, default=Status.DRAFT)
    title = models.CharField(max_length=200, blank=True)
    summary = models.TextField(blank=True)
    estimated_duration_weeks = models.PositiveSmallIntegerField(default=1)
    learning_outcomes = models.JSONField(default=list, blank=True)
    change_summary = models.TextField(blank=True)
    generation_request_id = models.UUIDField(null=True, blank=True)
    provider_metadata = models.JSONField(default=dict, blank=True)
    goal_snapshot = models.JSONField(default=dict, blank=True)
    base_version = models.ForeignKey(
        "self",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="derived_versions",
    )
    change_request = models.TextField(blank=True)
    generation_context = models.JSONField(default=dict, blank=True)
    schema_version = models.CharField(max_length=20, default="1.0")
    published_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("-version_number",)
        constraints = [
            models.UniqueConstraint(
                fields=("plan", "version_number"),
                name="unique_version_number_per_plan",
            ),
            models.CheckConstraint(
                condition=Q(version_number__gte=1),
                name="plan_version_number_gte_1",
            ),
            models.UniqueConstraint(
                fields=("plan", "generation_request_id"),
                condition=Q(generation_request_id__isnull=False),
                name="unique_generation_request_per_plan",
            ),
        ]

    def clean(self):
        super().clean()
        validate_learner_matches(self, "plan")

    def __str__(self):
        return f"{self.plan} v{self.version_number}"


class Milestone(LearnerOwnedModel):
    plan_version = models.ForeignKey(
        PlanVersion,
        on_delete=models.CASCADE,
        related_name="milestones",
    )
    stable_key = models.CharField(max_length=80, null=True, blank=True)
    title = models.CharField(max_length=200)
    objective = models.TextField()
    position = models.PositiveIntegerField()

    class Meta:
        ordering = ("position",)
        constraints = [
            models.UniqueConstraint(
                fields=("plan_version", "position"),
                name="unique_milestone_position_per_version",
            ),
            models.UniqueConstraint(
                fields=("plan_version", "stable_key"),
                condition=Q(stable_key__isnull=False),
                name="unique_milestone_key_per_version",
            ),
        ]

    def clean(self):
        super().clean()
        validate_learner_matches(self, "plan_version")

    def __str__(self):
        return self.title


class Activity(LearnerOwnedModel):
    class Kind(models.TextChoices):
        LESSON = "lesson", "Lesson"
        PRACTICE = "practice", "Practice"
        PROJECT = "project", "Project"
        ASSESSMENT = "assessment", "Assessment"

    plan_version = models.ForeignKey(
        PlanVersion,
        on_delete=models.CASCADE,
        related_name="activities",
    )
    milestone = models.ForeignKey(
        Milestone,
        on_delete=models.CASCADE,
        related_name="activities",
    )
    stable_key = models.CharField(max_length=80, null=True, blank=True)
    title = models.CharField(max_length=200)
    objective = models.TextField()
    kind = models.CharField(max_length=20, choices=Kind, default=Kind.LESSON)
    position = models.PositiveIntegerField()
    instructions = models.TextField(blank=True)
    lesson_content = models.TextField(blank=True)
    lesson_generation_request_id = models.UUIDField(null=True, blank=True)
    lesson_schema_version = models.CharField(max_length=20, blank=True)
    lesson_provider_metadata = models.JSONField(default=dict, blank=True)
    lesson_generated_at = models.DateTimeField(null=True, blank=True)
    expected_evidence = models.TextField(blank=True)
    evidence_requirements = models.JSONField(default=list, blank=True)
    resource_search_intents = models.JSONField(default=list, blank=True)
    estimated_minutes = models.PositiveIntegerField(null=True, blank=True)

    class Meta:
        ordering = ("position",)
        constraints = [
            models.UniqueConstraint(
                fields=("plan_version", "position"),
                name="unique_activity_position_per_version",
            ),
            models.UniqueConstraint(
                fields=("plan_version", "stable_key"),
                condition=Q(stable_key__isnull=False),
                name="unique_activity_key_per_version",
            ),
        ]

    def clean(self):
        super().clean()
        validate_learner_matches(self, "plan_version", "milestone")
        if self.milestone_id and self.milestone.plan_version_id != self.plan_version_id:
            raise ValidationError(
                {"milestone": "The milestone must belong to the same plan version."}
            )

    def __str__(self):
        return self.title


class Resource(LearnerOwnedModel):
    class VerificationStatus(models.TextChoices):
        PENDING = "pending", "Pending"
        VERIFIED = "verified", "Verified"
        REJECTED = "rejected", "Rejected"
        UNAVAILABLE = "unavailable", "Unavailable"

    activity = models.ForeignKey(
        Activity,
        on_delete=models.CASCADE,
        related_name="resources",
    )
    title = models.CharField(max_length=300)
    url = models.URLField(max_length=2048)
    source_name = models.CharField(max_length=200)
    description = models.TextField(blank=True)
    position = models.PositiveIntegerField(default=0)
    verification_status = models.CharField(
        max_length=20,
        choices=VerificationStatus,
        default=VerificationStatus.PENDING,
    )
    verified_at = models.DateTimeField(null=True, blank=True)
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ("position", "created_at")
        constraints = [
            models.UniqueConstraint(
                fields=("activity", "url"),
                name="unique_resource_url_per_activity",
            )
        ]

    def clean(self):
        super().clean()
        validate_learner_matches(self, "activity")

    def __str__(self):
        return self.title
