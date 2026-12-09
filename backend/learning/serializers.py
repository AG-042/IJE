from rest_framework import serializers

from .models import Goal, OnboardingResponse


QUESTION_KEYS = (
    "starting_point",
    "time_available",
    "preferred_approach",
    "constraints",
    "deadline",
)


class StrictFieldsMixin:
    """Reject unknown JSON fields instead of silently discarding them."""

    def to_internal_value(self, data):
        if isinstance(data, dict):
            unknown = set(data) - set(self.fields)
            if unknown:
                raise serializers.ValidationError(
                    {key: "This field is not allowed." for key in sorted(unknown)}
                )
        return super().to_internal_value(data)


class OnboardingAnswerSerializer(StrictFieldsMixin, serializers.Serializer):
    question_key = serializers.ChoiceField(choices=QUESTION_KEYS)
    question = serializers.CharField(max_length=500, trim_whitespace=True)
    answer = serializers.CharField(max_length=1000, trim_whitespace=True)
    choice = serializers.CharField(
        max_length=100,
        allow_blank=False,
        allow_null=True,
        required=False,
    )


class GoalInterpretationRequestSerializer(StrictFieldsMixin, serializers.Serializer):
    goal = serializers.CharField(min_length=15, max_length=600, trim_whitespace=True)
    responses = OnboardingAnswerSerializer(many=True, max_length=3, required=False)
    current_step = serializers.IntegerField(min_value=0, max_value=3)

    def validate(self, attrs):
        responses = attrs.get("responses", [])
        keys = [response["question_key"] for response in responses]
        if len(keys) != len(set(keys)):
            raise serializers.ValidationError(
                {"responses": "Each question may be answered only once."}
            )
        if len(responses) > attrs["current_step"]:
            raise serializers.ValidationError(
                {"current_step": "Cannot be lower than the number of responses."}
            )
        attrs["responses"] = responses
        return attrs


class QuestionOptionSerializer(StrictFieldsMixin, serializers.Serializer):
    value = serializers.CharField(min_length=1, max_length=100)
    label = serializers.CharField(min_length=1, max_length=120)


class FollowUpQuestionSerializer(StrictFieldsMixin, serializers.Serializer):
    key = serializers.ChoiceField(choices=QUESTION_KEYS)
    prompt = serializers.CharField(min_length=1, max_length=300)
    hint = serializers.CharField(min_length=1, max_length=300)
    options = QuestionOptionSerializer(many=True, max_length=6)


class PersistedOnboardingAnswerSerializer(OnboardingAnswerSerializer):
    question_definition = FollowUpQuestionSerializer(required=False)


class PersistedInterpretationSerializer(StrictFieldsMixin, serializers.Serializer):
    desired_outcome = serializers.CharField(min_length=1, max_length=600)
    skill_area = serializers.CharField(min_length=1, max_length=150)
    starting_point = serializers.CharField(
        allow_blank=False, allow_null=True, max_length=1000
    )
    time_available = serializers.CharField(
        allow_blank=False, allow_null=True, max_length=500
    )
    preferred_approach = serializers.CharField(
        allow_blank=False, allow_null=True, max_length=500
    )
    constraints = serializers.ListField(
        child=serializers.CharField(min_length=1, max_length=500),
        max_length=10,
    )
    deadline = serializers.DateField(allow_null=True)


class OnboardingSessionSerializer(StrictFieldsMixin, serializers.Serializer):
    client_draft_id = serializers.UUIDField()
    goal = serializers.CharField(min_length=15, max_length=600, trim_whitespace=True)
    responses = PersistedOnboardingAnswerSerializer(
        many=True, max_length=3, required=False
    )
    current_step = serializers.IntegerField(min_value=0, max_value=3)
    state = serializers.ChoiceField(choices=("awaiting", "complete"))
    interpretation = PersistedInterpretationSerializer()
    missing_fields = serializers.ListField(
        child=serializers.ChoiceField(choices=QUESTION_KEYS),
        max_length=5,
    )
    current_question = FollowUpQuestionSerializer(allow_null=True)

    def validate(self, attrs):
        responses = attrs.get("responses", [])
        keys = [response["question_key"] for response in responses]
        if len(keys) != len(set(keys)):
            raise serializers.ValidationError(
                {"responses": "Each question may be answered only once."}
            )
        if len(responses) > attrs["current_step"]:
            raise serializers.ValidationError(
                {"current_step": "Cannot be lower than the number of responses."}
            )
        if attrs["state"] == "awaiting" and attrs["current_question"] is None:
            raise serializers.ValidationError(
                {"current_question": "An awaiting session requires a question."}
            )
        if attrs["state"] == "complete" and attrs["current_question"] is not None:
            raise serializers.ValidationError(
                {"current_question": "A complete session cannot have a question."}
            )
        attrs["responses"] = responses
        return attrs

    @staticmethod
    def _title(goal):
        return goal if len(goal) <= 200 else f"{goal[:197].rstrip()}…"

    def save_for_learner(self, learner):
        data = self.validated_data
        interpretation = data["interpretation"]
        state = data["state"]
        goal, created = Goal.objects.update_or_create(
            learner=learner,
            client_draft_id=data["client_draft_id"],
            defaults={
                "title": self._title(data["goal"]),
                "description": data["goal"],
                "desired_outcome": interpretation["desired_outcome"],
                "skill_area": interpretation["skill_area"],
                "starting_point": interpretation.get("starting_point") or "",
                "time_available": interpretation.get("time_available") or "",
                "preferred_approach": interpretation.get("preferred_approach")
                or "",
                "constraints": {"items": interpretation.get("constraints", [])},
                "deadline": interpretation.get("deadline"),
                "status": (
                    Goal.Status.READY
                    if state == "complete"
                    else Goal.Status.CLARIFYING
                ),
                "onboarding_state": {
                    "state": state,
                    "current_step": data["current_step"],
                    "missing_fields": data["missing_fields"],
                    "current_question": data["current_question"],
                },
            },
        )

        retained_keys = []
        for position, response in enumerate(data["responses"]):
            key = response["question_key"]
            retained_keys.append(key)
            question_definition = response.get("question_definition") or {
                "key": key,
                "prompt": response["question"],
                "hint": "Update this answer in your own words.",
                "options": [],
            }
            OnboardingResponse.objects.update_or_create(
                goal=goal,
                question_key=key,
                defaults={
                    "learner": learner,
                    "question": response["question"],
                    "question_data": question_definition,
                    "answer": {
                        "text": response["answer"],
                        "choice": response.get("choice"),
                    },
                    "position": position,
                },
            )
        goal.onboarding_responses.exclude(question_key__in=retained_keys).delete()
        return goal, created


class OnboardingSessionQuerySerializer(StrictFieldsMixin, serializers.Serializer):
    goal = serializers.UUIDField(required=False)


def serialize_onboarding_session(goal):
    state = goal.onboarding_state or {}
    constraints = goal.constraints or {}
    if isinstance(constraints, dict):
        constraints = constraints.get("items", [])
    responses = []
    for response in goal.onboarding_responses.all():
        answer = response.answer if isinstance(response.answer, dict) else {}
        responses.append(
            {
                "question_key": response.question_key,
                "question": response.question,
                "answer": answer.get("text", response.answer),
                "choice": answer.get("choice"),
                "question_definition": response.question_data,
            }
        )
    return {
        "goal_id": str(goal.id),
        "goal_status": goal.status,
        "client_draft_id": str(goal.client_draft_id),
        "goal": goal.description,
        "responses": responses,
        "current_step": state.get("current_step", len(responses)),
        "state": state.get(
            "state",
            "complete"
            if goal.status in {Goal.Status.READY, Goal.Status.PLANNED}
            else "awaiting",
        ),
        "interpretation": {
            "desired_outcome": goal.desired_outcome,
            "skill_area": goal.skill_area,
            "starting_point": goal.starting_point or None,
            "time_available": goal.time_available or None,
            "preferred_approach": goal.preferred_approach or None,
            "constraints": constraints,
            "deadline": goal.deadline.isoformat() if goal.deadline else None,
        },
        "missing_fields": state.get("missing_fields", []),
        "current_question": state.get("current_question"),
    }


class CurriculumGenerationRequestSerializer(StrictFieldsMixin, serializers.Serializer):
    request_id = serializers.UUIDField()
    base_version_id = serializers.UUIDField(allow_null=True)
    change_request = serializers.CharField(
        allow_blank=True,
        allow_null=True,
        max_length=1000,
        trim_whitespace=True,
    )

    def validate_change_request(self, value):
        return value or ""


class CurriculumQuerySerializer(StrictFieldsMixin, serializers.Serializer):
    version = serializers.UUIDField(required=False)


class JourneyProgressRequestSerializer(StrictFieldsMixin, serializers.Serializer):
    action = serializers.ChoiceField(choices=("start", "complete"))


class LessonGenerationRequestSerializer(StrictFieldsMixin, serializers.Serializer):
    request_id = serializers.UUIDField()
