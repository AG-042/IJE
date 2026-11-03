import uuid

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models


class TimeStampedModel(models.Model):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True


class LearnerOwnedModel(TimeStampedModel):
    learner = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="%(app_label)s_%(class)s_records",
        related_query_name="%(app_label)s_%(class)s",
    )

    class Meta:
        abstract = True


def validate_learner_matches(instance, *field_names):
    """Reject relationships that cross account ownership boundaries."""

    if not instance.learner_id:
        return

    errors = {}
    for field_name in field_names:
        related = getattr(instance, field_name, None)
        related_learner_id = getattr(related, "learner_id", None)
        if related is not None and related_learner_id != instance.learner_id:
            errors[field_name] = "This object must belong to the same learner."

    if errors:
        raise ValidationError(errors)
