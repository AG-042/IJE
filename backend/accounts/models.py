import uuid

from django.contrib.auth.models import AbstractUser
from django.db import models

from .managers import UserManager


class User(AbstractUser):
    id = models.UUIDField(primary_key=True, default=uuid.uuid4, editable=False)
    username = None
    email = models.EmailField(unique=True)
    google_sub = models.CharField(max_length=255, unique=True, null=True, blank=True)

    USERNAME_FIELD = "email"
    REQUIRED_FIELDS = []

    objects = UserManager()

    def __str__(self):
        return self.email


class PilotInvite(models.Model):
    # Store only digests, never the code shared with the learner.
    digest = models.CharField(max_length=64, primary_key=True)
    learner = models.OneToOneField(
        User, null=True, blank=True, on_delete=models.PROTECT, related_name="pilot_invite",
    )
    enabled = models.BooleanField(default=True)
    ai_calls = models.PositiveIntegerField(default=0)
    terms_version = models.CharField(max_length=32, blank=True, default="")
    terms_accepted_at = models.DateTimeField(null=True, blank=True)


class PilotBudget(models.Model):
    name = models.CharField(max_length=32, primary_key=True)
    ai_calls = models.PositiveIntegerField(default=0)
