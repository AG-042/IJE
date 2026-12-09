from contextvars import ContextVar
from functools import wraps

from django.conf import settings
from django.db import transaction
from django.db.models import F
from rest_framework.exceptions import APIException, NotAuthenticated, PermissionDenied

from .models import PilotBudget, PilotInvite

PILOT_LEARNER = ContextVar("pilot_learner", default=None)


class PilotLimitReached(APIException):
    status_code = 429
    default_code = "pilot_ai_limit"
    default_detail = "The pilot AI review limit is reached. You can still open saved work."


def pilot_ai_view(func):
    @wraps(func)
    def wrapped(view, request, *args, **kwargs):
        if not settings.PILOT_ACCESS_REQUIRED:
            return func(view, request, *args, **kwargs)
        if not request.user.is_authenticated:
            raise NotAuthenticated("Join the pilot or sign in to continue.")
        if not PilotInvite.objects.filter(learner=request.user, enabled=True).exists():
            raise PermissionDenied("This account does not have an active pilot invite.")
        token = PILOT_LEARNER.set(request.user.pk)
        try:
            return func(view, request, *args, **kwargs)
        finally:
            PILOT_LEARNER.reset(token)
    return wrapped


def reserve_pilot_ai_call():
    if not settings.PILOT_ACCESS_REQUIRED:
        return
    learner = PILOT_LEARNER.get()
    if learner is None:
        raise PermissionDenied("This request is not authorized for pilot AI.")
    # A transaction and conditional increments enforce caps across processes.
    # Lock the shared row first, and roll it back if the learner cap is reached.
    with transaction.atomic():
        PilotBudget.objects.get_or_create(name="capcut-pilot")
        if not PilotBudget.objects.filter(
            name="capcut-pilot", ai_calls__lt=settings.PILOT_TOTAL_AI_CALLS,
        ).update(ai_calls=F("ai_calls") + 1):
            raise PilotLimitReached()
        if not PilotInvite.objects.filter(
            learner_id=learner, enabled=True, ai_calls__lt=settings.PILOT_LEARNER_AI_CALLS,
        ).update(ai_calls=F("ai_calls") + 1):
            raise PilotLimitReached()
