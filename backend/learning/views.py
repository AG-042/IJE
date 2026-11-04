from django.db import transaction
from rest_framework import permissions, status
from rest_framework.exceptions import APIException
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from .models import Goal
from .serializers import (
    GoalInterpretationRequestSerializer,
    OnboardingSessionSerializer,
    serialize_onboarding_session,
)
from .services.goal_interpretation import (
    ProviderConfigurationError,
    ProviderOutputError,
    ProviderRefusalError,
    ProviderUnavailableError,
    get_goal_interpretation_provider,
)


class GoalInterpretationApiError(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE

    def __init__(self, code, message, *, status_code=None):
        self.status_code = status_code or self.status_code
        super().__init__({"code": code, "detail": message})


class GoalInterpretationView(APIView):
    permission_classes = (permissions.AllowAny,)
    throttle_classes = (ScopedRateThrottle,)
    throttle_scope = "goal_interpretation"

    def post(self, request):
        serializer = GoalInterpretationRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data

        try:
            provider = get_goal_interpretation_provider()
            result = provider.interpret(
                goal=data["goal"],
                responses=data["responses"],
                current_step=data["current_step"],
            )
        except ProviderConfigurationError as error:
            raise GoalInterpretationApiError(
                "goal_interpretation_not_configured",
                "Goal interpretation is not configured.",
            ) from error
        except ProviderRefusalError as error:
            raise GoalInterpretationApiError(
                "goal_not_interpretable",
                "We could not interpret that goal. Try describing a concrete learning outcome.",
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            ) from error
        except ProviderOutputError as error:
            raise GoalInterpretationApiError(
                "invalid_ai_output",
                "The interpretation response was incomplete. Please try again.",
            ) from error
        except ProviderUnavailableError as error:
            raise GoalInterpretationApiError(
                "goal_interpretation_unavailable",
                "Goal interpretation is temporarily unavailable. Please try again.",
            ) from error

        return Response(result.model_dump(mode="json"), status=status.HTTP_200_OK)


class OnboardingSessionView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request):
        goal = (
            Goal.objects.filter(
                learner=request.user,
                status__in=(
                    Goal.Status.DRAFT,
                    Goal.Status.CLARIFYING,
                    Goal.Status.READY,
                ),
            )
            .prefetch_related("onboarding_responses")
            .first()
        )
        if goal is None:
            return Response(status=status.HTTP_204_NO_CONTENT)
        return Response(serialize_onboarding_session(goal))

    @transaction.atomic
    def put(self, request):
        serializer = OnboardingSessionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        goal, created = serializer.save_for_learner(request.user)
        goal = Goal.objects.prefetch_related("onboarding_responses").get(pk=goal.pk)
        return Response(
            serialize_onboarding_session(goal),
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )
