from django.db import models
from django.db.models import Q

from .common import LearnerOwnedModel, validate_learner_matches
from .curriculum import Activity


class Exercise(LearnerOwnedModel):
    activity = models.ForeignKey(
        Activity,
        on_delete=models.CASCADE,
        related_name="exercises",
    )
    stable_key = models.CharField(max_length=80, null=True, blank=True)
    title = models.CharField(max_length=200)
    instructions = models.TextField()
    rubric = models.JSONField(default=list, blank=True)
    evidence_keys = models.JSONField(default=list, blank=True)
    expected_evidence = models.TextField(blank=True)
    position = models.PositiveIntegerField(default=0)
    max_attempts = models.PositiveIntegerField(null=True, blank=True)

    class Meta:
        ordering = ("position",)
        constraints = [
            models.UniqueConstraint(
                fields=("activity", "position"),
                name="unique_exercise_position_per_activity",
            ),
            models.UniqueConstraint(
                fields=("activity", "stable_key"),
                condition=Q(stable_key__isnull=False),
                name="unique_exercise_key_per_activity",
            ),
            models.CheckConstraint(
                condition=Q(max_attempts__isnull=True) | Q(max_attempts__gte=1),
                name="exercise_max_attempts_gte_1",
            ),
        ]

    def clean(self):
        super().clean()
        validate_learner_matches(self, "activity")

    def __str__(self):
        return self.title


class Submission(LearnerOwnedModel):
    class Status(models.TextChoices):
        SUBMITTED = "submitted", "Submitted"
        REVIEWING = "reviewing", "Reviewing"
        REVIEWED = "reviewed", "Reviewed"
        FAILED = "failed", "Feedback failed"

    exercise = models.ForeignKey(
        Exercise,
        on_delete=models.CASCADE,
        related_name="submissions",
    )
    attempt_number = models.PositiveIntegerField()
    content = models.TextField()
    attachments = models.JSONField(default=list, blank=True)
    status = models.CharField(
        max_length=20,
        choices=Status,
        default=Status.SUBMITTED,
    )
    submitted_at = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ("-attempt_number",)
        constraints = [
            models.UniqueConstraint(
                fields=("exercise", "learner", "attempt_number"),
                name="unique_submission_attempt_per_learner",
            ),
            models.CheckConstraint(
                condition=Q(attempt_number__gte=1),
                name="submission_attempt_number_gte_1",
            ),
        ]

    def clean(self):
        super().clean()
        validate_learner_matches(self, "exercise")

    def __str__(self):
        return f"{self.exercise} attempt {self.attempt_number}"


class Feedback(LearnerOwnedModel):
    class Status(models.TextChoices):
        DRAFT = "draft", "Draft"
        PUBLISHED = "published", "Published"
        FAILED = "failed", "Generation failed"

    submission = models.ForeignKey(
        Submission,
        on_delete=models.CASCADE,
        related_name="feedback_versions",
    )
    version_number = models.PositiveIntegerField(default=1)
    status = models.CharField(max_length=20, choices=Status, default=Status.DRAFT)
    rubric_results = models.JSONField(default=list, blank=True)
    summary = models.TextField(blank=True)
    next_steps = models.TextField(blank=True)
    score = models.DecimalField(max_digits=5, decimal_places=2, null=True, blank=True)
    published_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ("-version_number",)
        constraints = [
            models.UniqueConstraint(
                fields=("submission", "version_number"),
                name="unique_feedback_version_per_submission",
            ),
            models.CheckConstraint(
                condition=Q(version_number__gte=1),
                name="feedback_version_number_gte_1",
            ),
            models.CheckConstraint(
                condition=Q(score__isnull=True) | (Q(score__gte=0) & Q(score__lte=100)),
                name="feedback_score_between_0_and_100",
            ),
        ]

    def clean(self):
        super().clean()
        validate_learner_matches(self, "submission")

    def __str__(self):
        return f"Feedback v{self.version_number} for {self.submission}"
