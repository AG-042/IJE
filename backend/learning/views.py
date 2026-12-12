from django.core.exceptions import RequestDataTooBig
from django.db import transaction
from django.shortcuts import get_object_or_404
from rest_framework import permissions, status
from rest_framework.exceptions import APIException, NotFound
from rest_framework.response import Response
from rest_framework.throttling import ScopedRateThrottle
from rest_framework.views import APIView

from accounts.pilot import pilot_ai_view
from accounts.pilot_privacy import guard_pilot_text

from .models import Activity, Goal
from .serializers import (
    CurriculumGenerationRequestSerializer,
    CurriculumQuerySerializer,
    GoalInterpretationRequestSerializer,
    JourneyProgressRequestSerializer,
    LessonGenerationRequestSerializer,
    OnboardingSessionSerializer,
    OnboardingSessionQuerySerializer,
    serialize_onboarding_session,
)
from .services.curriculum_generation import (
    CurriculumProviderConfigurationError,
    CurriculumProviderIncompleteError,
    CurriculumProviderOutputError,
    CurriculumProviderQuotaError,
    CurriculumProviderRateLimitError,
    CurriculumProviderRefusalError,
    CurriculumProviderTimeoutError,
    CurriculumProviderUnavailableError,
)
from .services.curriculum_planning import (
    CurriculumVersionNotFoundError,
    GoalNotReadyError,
    activate_curriculum_version,
    generate_curriculum_version,
    get_curriculum_for_goal,
)
from .services.goal_interpretation import (
    ProviderConfigurationError,
    ProviderOutputError,
    ProviderRefusalError,
    ProviderUnavailableError,
    get_goal_interpretation_provider,
)
from .services.journey_workspace import (
    JourneyActivityNotFoundError,
    JourneyNotReadyError,
    get_journey,
    get_journey_activity,
    update_activity_progress,
)
from .services.goal_library import list_goal_library
from .services.lesson_content import generate_activity_lesson
from .services.screenshot_feedback import (
    ReviewError, normalize_screenshot, pilot_exercise, review_status, submit_review,
)
from .services.lesson_generation import (
    LessonProviderConfigurationError,
    LessonProviderIncompleteError,
    LessonProviderOutputError,
    LessonProviderRateLimitError,
    LessonProviderRefusalError,
    LessonProviderTimeoutError,
    LessonProviderUnavailableError,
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

    @pilot_ai_view
    def post(self, request):
        serializer = GoalInterpretationRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        guard_pilot_text([data["goal"], data["responses"]])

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
        query = OnboardingSessionQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        goal_id = query.validated_data.get("goal")
        goals = Goal.objects.filter(learner=request.user).prefetch_related(
            "onboarding_responses"
        )
        if goal_id:
            goal = get_object_or_404(goals, id=goal_id)
        else:
            goal = goals.filter(
                status__in=(
                    Goal.Status.DRAFT,
                    Goal.Status.CLARIFYING,
                    Goal.Status.READY,
                    Goal.Status.PLANNED,
                ),
            ).first()
        if goal is None:
            return Response(status=status.HTTP_204_NO_CONTENT)
        return Response(serialize_onboarding_session(goal))

    @transaction.atomic
    def put(self, request):
        serializer = OnboardingSessionSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        guard_pilot_text(serializer.validated_data)
        goal, created = serializer.save_for_learner(request.user)
        goal = Goal.objects.prefetch_related("onboarding_responses").get(pk=goal.pk)
        return Response(
            serialize_onboarding_session(goal),
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class CurriculumApiError(APIException):
    def __init__(self, code, message, *, status_code):
        self.status_code = status_code
        super().__init__({"code": code, "detail": message})


def _owned_goal(request, goal_id):
    return get_object_or_404(Goal, id=goal_id, learner=request.user)


class GoalLibraryView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request):
        return Response(list_goal_library(request.user))


class CurriculumDetailView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request, goal_id):
        goal = _owned_goal(request, goal_id)
        query = CurriculumQuerySerializer(data=request.query_params)
        query.is_valid(raise_exception=True)
        try:
            payload = get_curriculum_for_goal(
                goal,
                version_id=query.validated_data.get("version"),
            )
        except CurriculumVersionNotFoundError as error:
            raise NotFound("Curriculum version not found.") from error
        if payload is None:
            raise NotFound("Curriculum not found.")
        return Response(payload)


class CurriculumGenerateView(APIView):
    permission_classes = (permissions.IsAuthenticated,)
    throttle_classes = (ScopedRateThrottle,)
    throttle_scope = "curriculum_generation"

    @pilot_ai_view
    def post(self, request, goal_id):
        goal = _owned_goal(request, goal_id)
        serializer = CurriculumGenerationRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        data = serializer.validated_data
        guard_pilot_text(data["change_request"])
        try:
            payload, created = generate_curriculum_version(
                goal=goal,
                request_id=data["request_id"],
                base_version_id=data["base_version_id"],
                change_request=data["change_request"],
            )
        except GoalNotReadyError as error:
            raise CurriculumApiError(
                "goal_not_ready",
                "Complete and save onboarding before creating a game plan.",
                status_code=status.HTTP_409_CONFLICT,
            ) from error
        except CurriculumVersionNotFoundError as error:
            raise NotFound("Curriculum version not found.") from error
        except CurriculumProviderConfigurationError as error:
            raise CurriculumApiError(
                "curriculum_generation_not_configured",
                "Curriculum generation is not configured.",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            ) from error
        except CurriculumProviderRefusalError as error:
            raise CurriculumApiError(
                "curriculum_generation_refused",
                "We could not create a plan for that request. Try a more concrete learning goal.",
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            ) from error
        except CurriculumProviderIncompleteError as error:
            raise CurriculumApiError(
                "curriculum_generation_incomplete",
                "The plan stopped before it was complete. Please try again.",
                status_code=status.HTTP_502_BAD_GATEWAY,
            ) from error
        except CurriculumProviderOutputError as error:
            raise CurriculumApiError(
                "invalid_curriculum",
                "The generated plan was incomplete or inconsistent. Please try again.",
                status_code=status.HTTP_502_BAD_GATEWAY,
            ) from error
        except CurriculumProviderTimeoutError as error:
            raise CurriculumApiError(
                "curriculum_generation_timeout",
                "Plan generation took too long. Please try again.",
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            ) from error
        except CurriculumProviderQuotaError as error:
            raise CurriculumApiError(
                "curriculum_provider_quota_exhausted",
                "OpenAI API credits are exhausted. Add credits to the configured project, then try the same request again.",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            ) from error
        except CurriculumProviderRateLimitError as error:
            raise CurriculumApiError(
                "curriculum_provider_rate_limited",
                "The plan service is busy. Please try again shortly.",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            ) from error
        except CurriculumProviderUnavailableError as error:
            raise CurriculumApiError(
                "curriculum_generation_unavailable",
                "Plan generation is temporarily unavailable. Please try again.",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            ) from error
        return Response(
            payload,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )


class CurriculumActivateView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request, goal_id, version_id):
        goal = _owned_goal(request, goal_id)
        if request.data not in ({}, None):
            raise CurriculumApiError(
                "validation_error",
                "This request does not accept a body.",
                status_code=status.HTTP_400_BAD_REQUEST,
            )
        try:
            payload = activate_curriculum_version(
                goal=goal,
                version_id=version_id,
            )
        except CurriculumVersionNotFoundError as error:
            raise NotFound("Curriculum version not found.") from error
        return Response(payload)


def _journey_not_ready():
    return CurriculumApiError(
        "journey_not_ready",
        "Activate a game plan before opening your journey.",
        status_code=status.HTTP_409_CONFLICT,
    )


class JourneyDetailView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request, goal_id):
        goal = _owned_goal(request, goal_id)
        try:
            return Response(get_journey(goal))
        except JourneyNotReadyError as error:
            raise _journey_not_ready() from error


class JourneyActivityDetailView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def get(self, request, goal_id, activity_id):
        goal = _owned_goal(request, goal_id)
        try:
            return Response(get_journey_activity(goal, activity_id))
        except JourneyNotReadyError as error:
            raise _journey_not_ready() from error
        except JourneyActivityNotFoundError as error:
            raise NotFound("Activity not found.") from error


class JourneyActivityProgressView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def post(self, request, goal_id, activity_id):
        goal = _owned_goal(request, goal_id)
        serializer = JourneyProgressRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            payload = update_activity_progress(
                goal=goal,
                activity_id=activity_id,
                action=serializer.validated_data["action"],
            )
        except JourneyNotReadyError as error:
            raise _journey_not_ready() from error
        except JourneyActivityNotFoundError as error:
            raise NotFound("Activity not found.") from error
        return Response(payload)


class JourneyActivityLessonGenerateView(APIView):
    permission_classes = (permissions.IsAuthenticated,)
    throttle_classes = (ScopedRateThrottle,)
    throttle_scope = "lesson_generation"

    @pilot_ai_view
    def post(self, request, goal_id, activity_id):
        goal = _owned_goal(request, goal_id)
        serializer = LessonGenerationRequestSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            payload, created = generate_activity_lesson(
                goal=goal,
                activity_id=activity_id,
                request_id=serializer.validated_data["request_id"],
            )
        except JourneyNotReadyError as error:
            raise _journey_not_ready() from error
        except JourneyActivityNotFoundError as error:
            raise NotFound("Activity not found.") from error
        except LessonProviderConfigurationError as error:
            raise CurriculumApiError(
                "lesson_generation_not_configured",
                "Lesson generation is not configured.",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            ) from error
        except LessonProviderRefusalError as error:
            raise CurriculumApiError(
                "lesson_generation_refused",
                "We could not create this lesson. Please try another activity.",
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            ) from error
        except LessonProviderIncompleteError as error:
            raise CurriculumApiError(
                "lesson_generation_incomplete",
                "The lesson stopped before it was complete. Please try again.",
                status_code=status.HTTP_502_BAD_GATEWAY,
            ) from error
        except LessonProviderOutputError as error:
            raise CurriculumApiError(
                "invalid_lesson",
                "The generated lesson was incomplete or inconsistent. Please try again.",
                status_code=status.HTTP_502_BAD_GATEWAY,
            ) from error
        except LessonProviderTimeoutError as error:
            raise CurriculumApiError(
                "lesson_generation_timeout",
                "Lesson generation took too long. Please try again.",
                status_code=status.HTTP_504_GATEWAY_TIMEOUT,
            ) from error
        except LessonProviderRateLimitError as error:
            raise CurriculumApiError(
                "lesson_provider_rate_limited",
                "The lesson service is busy. Please try again shortly.",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            ) from error
        except LessonProviderUnavailableError as error:
            raise CurriculumApiError(
                "lesson_generation_unavailable",
                "Lesson generation is temporarily unavailable. Please try again.",
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            ) from error
        return Response(
            payload,
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )

class JourneyScreenshotFeedbackView(APIView):
    permission_classes = (permissions.IsAuthenticated,)

    def _exercise(self, request, goal_id, activity_id):
        goal = _owned_goal(request, goal_id)
        activity = get_object_or_404(
            Activity.objects.select_related("plan_version__plan__goal").prefetch_related("exercises"),
            pk=activity_id, learner=goal.learner,
            plan_version__plan__goal=goal,
            plan_version__active_for_plan__goal=goal,
            plan_version__status="published",
        )
        exercise = pilot_exercise(activity)
        if exercise is None:
            raise NotFound("Screenshot feedback is not available for this activity.")
        return exercise

    def get(self, request, goal_id, activity_id):
        return Response(review_status(self._exercise(request, goal_id, activity_id)))

    @pilot_ai_view
    def post(self, request, goal_id, activity_id):
        exercise = self._exercise(request, goal_id, activity_id)
        if request.headers.get("X-IJE-Review-Consent") != "1":
            raise CurriculumApiError("review_consent_required", "Confirm that IJE may send the screenshot for AI feedback.", status_code=400)
        try:
            image = normalize_screenshot(request.body, request.content_type)
            return Response(submit_review(exercise, image), status=status.HTTP_201_CREATED)
        except RequestDataTooBig as error:
            raise CurriculumApiError("image_size", "Choose a smaller screenshot.", status_code=413) from error
        except ReviewError as error:
            raise CurriculumApiError(error.code, str(error), status_code=error.status_code) from error
