from django.core.exceptions import ValidationError
from django.db import models

from .common import LearnerOwnedModel, validate_learner_matches
from .curriculum import Activity, PlanVersion
from .goals import Goal


class Conversation(LearnerOwnedModel):
    goal = models.ForeignKey(
        Goal,
        on_delete=models.CASCADE,
        related_name="conversations",
    )
    plan_version = models.ForeignKey(
        PlanVersion,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="conversations",
    )
    activity = models.ForeignKey(
        Activity,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="conversations",
    )
    title = models.CharField(max_length=200, blank=True)
    is_closed = models.BooleanField(default=False)

    class Meta:
        ordering = ("-updated_at",)

    def clean(self):
        super().clean()
        validate_learner_matches(self, "goal", "plan_version", "activity")
        if self.plan_version_id and self.plan_version.plan.goal_id != self.goal_id:
            raise ValidationError(
                {"plan_version": "The plan version must belong to this goal."}
            )
        if (
            self.activity_id
            and self.plan_version_id
            and self.activity.plan_version_id != self.plan_version_id
        ):
            raise ValidationError(
                {"activity": "The activity must belong to the selected plan version."}
            )

    def __str__(self):
        return self.title or f"Conversation for {self.goal}"


class Message(LearnerOwnedModel):
    class Role(models.TextChoices):
        USER = "user", "User"
        ASSISTANT = "assistant", "Assistant"
        SYSTEM = "system", "System"

    conversation = models.ForeignKey(
        Conversation,
        on_delete=models.CASCADE,
        related_name="messages",
    )
    role = models.CharField(max_length=20, choices=Role)
    content = models.TextField()
    metadata = models.JSONField(default=dict, blank=True)

    class Meta:
        ordering = ("created_at",)

    def clean(self):
        super().clean()
        validate_learner_matches(self, "conversation")

    def __str__(self):
        return f"{self.get_role_display()} message"
