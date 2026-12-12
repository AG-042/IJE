from datetime import timedelta

from django.conf import settings
from django.contrib.auth import get_user_model
from django.db import transaction
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import permissions, serializers
from rest_framework.exceptions import APIException, NotFound
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.pilot import PilotLimitReached, pilot_ai_view, reserve_pilot_ai_call
from accounts.pilot_privacy import guard_pilot_text

from .models import Activity, Conversation, Goal, Message
from .services.lesson_coach import SECRET, advance, coach_track, current_card, explain_blocker

TITLE = "IJE lesson coach v1"
TURN_LIMIT = 24
LEARNER_AI_LIMIT = 48


class CoachError(APIException):
    def __init__(self, code, detail, status_code):
        self.status_code = status_code
        super().__init__({"code": code, "detail": detail})


class ReplySerializer(serializers.Serializer):
    message = serializers.CharField(min_length=1, max_length=500)
    request_id = serializers.UUIDField()

    def validate_message(self, message):
        if SECRET.search(message):
            raise serializers.ValidationError("Remove passwords, keys, or connection strings before sending.")
        return message


def state_of(conversation, track, activity):
    if not conversation:
        return {}, current_card(track, {}, activity.title), []
    saved = list(conversation.messages.filter(
        role=Message.Role.ASSISTANT, metadata__status="done",
    ).order_by("-created_at", "-id")[:TURN_LIMIT])
    latest = saved[0].metadata if saved else {}
    facts = latest.get("facts", {})
    if latest.get("activity") == str(activity.pk):
        card = latest["card"]
    else:
        card = current_card(track, {**facts, "checked": False}, activity.title)
    history = [
        {"id": str(row.id), "learner": row.metadata["learner_text"], "coach": row.metadata["card"]}
        for row in reversed(saved)
    ]
    return facts, card, history


def payload(conversation, track, activity):
    facts, card, history = state_of(conversation, track, activity)
    known = {key: facts[key] for key in ("device", "stack", "database", "host")
             if facts.get(key) and facts[key] != "unknown"}
    if known.get("stack") == "static":
        known["stack"] = "Plain HTML/CSS"
    if known.get("database") in ("yes", "no"):
        known["database"] = "Used" if known["database"] == "yes" else "Not used"
    if track == "deployment":
        stack = facts.get("stack", "")
        if stack == "static":
            path = ["Choose a static host", "Publish the site", "Check the public link"]
        elif stack and stack != "unknown":
            path = ["Match hosting to your stack", "Deploy and check the app", "Test the main visitor flow"]
            if facts.get("database") == "yes":
                path.insert(1, "Connect the database")
        else:
            path = []
    else:
        path = ["Open or record a practice clip", "Make the edit", "Play it back and check"] if facts.get("device") in ("Phone", "Computer") else []
    return {"card": card, "history": history, "known": known, "path": path, "closed": len(history) >= TURN_LIMIT,
            "ai_help": settings.LESSON_COACH_AI_ENABLED}


class LessonCoachView(APIView):
    permission_classes = (permissions.IsAuthenticated,)
    throttle_classes = (ScopedRateThrottle,)
    throttle_scope = "lesson_coach"

    def lesson(self, request, goal_id, activity_id):
        if not settings.LESSON_COACH_ENABLED:
            raise NotFound()
        goal = get_object_or_404(Goal, pk=goal_id, learner=request.user)
        track = coach_track(goal)
        if not track:
            raise NotFound()
        activity = get_object_or_404(Activity, pk=activity_id, learner=request.user,
                                     plan_version__plan__goal=goal, plan_version__status="published",
                                     plan_version__active_for_plan__goal=goal)
        return goal, track, activity

    def conversation(self, goal):
        return Conversation.objects.filter(goal=goal, learner_id=goal.learner_id, title=TITLE,
                                           plan_version=None, activity=None).first()

    @pilot_ai_view
    def get(self, request, goal_id, activity_id):
        goal, track, activity = self.lesson(request, goal_id, activity_id)
        return Response(payload(self.conversation(goal), track, activity))

    @pilot_ai_view
    def post(self, request, goal_id, activity_id):
        goal, track, activity = self.lesson(request, goal_id, activity_id)
        serializer = ReplySerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        learner_text = data["message"]
        guard_pilot_text(learner_text)
        request_id = str(data["request_id"])
        with transaction.atomic():
            get_user_model().objects.select_for_update().get(pk=request.user.pk)
            conversation = self.conversation(goal) or Conversation.objects.create(
                learner=request.user, goal=goal, title=TITLE,
            )
            existing = conversation.messages.filter(metadata__request_id=request_id).first()
            if existing and existing.metadata["status"] == "done":
                return Response(payload(conversation, track, activity))
            if conversation.messages.filter(
                metadata__status="pending", created_at__gt=timezone.now() - timedelta(seconds=24),
            ).exists():
                raise CoachError("coach_busy", "The coach is still replying. Try again in a moment.", 409)
            if existing:
                raise CoachError("coach_retry", "That reply didn’t finish. Edit it slightly to send it again.", 409)
            if conversation.messages.count() >= TURN_LIMIT:
                raise CoachError("coach_limit", "You’ve reached the preview limit for this journey. Your notes are still here.", 429)
            facts, _, _ = state_of(conversation, track, activity)
            facts, card, needs_help = advance(track, facts, learner_text, activity.title)
            ai = needs_help and settings.LESSON_COACH_AI_ENABLED and Message.objects.filter(
                learner=request.user, conversation__title=TITLE, metadata__ai=True,
            ).count() < LEARNER_AI_LIMIT
            pilot_limit = False
            if ai:
                try:
                    reserve_pilot_ai_call()
                except PilotLimitReached:
                    # Save ordinary coaching even when shared pilot AI is exhausted.
                    ai = False
                    pilot_limit = True
            metadata = {"request_id": request_id, "status": "pending" if ai else "done",
                        "activity": str(activity.pk), "facts": facts, "card": card,
                        "learner_text": learner_text, "ai": ai}
            if needs_help and not ai:
                metadata["card"] = {**card, "explanation": (
                    "The pilot AI limit is reached. You can still follow the next step."
                    if pilot_limit else
                    "Tell me what you see or where you’re stuck. Don’t share passwords or keys."
                )}
            row = Message.objects.create(conversation=conversation, learner=request.user, role=Message.Role.ASSISTANT,
                                         content="", metadata=metadata)
        if ai:
            brief = activity.instructions if not SECRET.search(activity.instructions) else ""
            metadata["card"] = explain_blocker(track, activity.title, brief, facts, learner_text, card)
            metadata["status"] = "done"
            row.metadata = metadata
            row.save(update_fields=["metadata", "updated_at"])
        return Response(payload(conversation, track, activity))
