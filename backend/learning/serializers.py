from rest_framework import serializers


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
