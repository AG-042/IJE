import uuid

from django.conf import settings
from django.db import models

from .common import LearnerOwnedModel, TimeStampedModel, validate_learner_matches


class LearnerProfile(TimeStampedModel):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="learner_profile",
    )
    display_name = models.CharField(max_length=150, blank=True)
    timezone = models.CharField(max_length=64, default="UTC")
    preferences = models.JSONField(default=dict, blank=True)

    def __str__(self):
        return self.display_name or self.user.email


class Goal(LearnerOwnedModel):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        CLARIFYING = "clarifying", "Clarifying"
        READY = "ready", "Ready for planning"
        PLANNED = "planned", "Planned"
        ARCHIVED = "archived", "Archived"

    title = models.CharField(max_length=200)
    description = models.TextField()
    client_draft_id = models.UUIDField(default=uuid.uuid4, editable=False)
    desired_outcome = models.TextField(blank=True)
    skill_area = models.CharField(max_length=150, blank=True)
    starting_point = models.TextField(blank=True)
    time_available = models.TextField(blank=True)
    preferred_approach = models.TextField(blank=True)
    constraints = models.JSONField(default=dict, blank=True)
    deadline = models.DateField(null=True, blank=True)
    onboarding_state = models.JSONField(default=dict, blank=True)
    status = models.CharField(max_length=20, choices=Status, default=Status.DRAFT)

    class Meta:
        ordering = ("-created_at",)
        constraints = [
            models.UniqueConstraint(
                fields=("learner", "client_draft_id"),
                name="unique_goal_draft_per_learner",
            )
        ]

    def __str__(self):
        return self.title


class OnboardingResponse(LearnerOwnedModel):
    goal = models.ForeignKey(
        Goal,
        on_delete=models.CASCADE,
        related_name="onboarding_responses",
    )
    question_key = models.SlugField(max_length=100)
    question = models.TextField()
    question_data = models.JSONField(default=dict, blank=True)
    answer = models.JSONField()
    position = models.PositiveIntegerField(default=0)

    class Meta:
        ordering = ("position", "created_at")
        constraints = [
            models.UniqueConstraint(
                fields=("goal", "question_key"),
                name="unique_onboarding_question_per_goal",
            )
        ]

    def clean(self):
        super().clean()
        validate_learner_matches(self, "goal")

    def __str__(self):
        return f"{self.goal}: {self.question_key}"
