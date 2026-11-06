from django.urls import path

from .views import (
    CurriculumActivateView,
    CurriculumDetailView,
    CurriculumGenerateView,
    GoalInterpretationView,
    JourneyActivityDetailView,
    JourneyActivityLessonGenerateView,
    JourneyActivityProgressView,
    JourneyDetailView,
    OnboardingSessionView,
)


app_name = "learning"

urlpatterns = [
    path(
        "onboarding/interpret/",
        GoalInterpretationView.as_view(),
        name="goal-interpretation",
    ),
    path(
        "onboarding/session/",
        OnboardingSessionView.as_view(),
        name="onboarding-session",
    ),
    path(
        "goals/<uuid:goal_id>/curriculum/",
        CurriculumDetailView.as_view(),
        name="curriculum-detail",
    ),
    path(
        "goals/<uuid:goal_id>/curriculum/generate/",
        CurriculumGenerateView.as_view(),
        name="curriculum-generate",
    ),
    path(
        "goals/<uuid:goal_id>/curriculum/versions/<uuid:version_id>/activate/",
        CurriculumActivateView.as_view(),
        name="curriculum-activate",
    ),
    path(
        "goals/<uuid:goal_id>/journey/",
        JourneyDetailView.as_view(),
        name="journey-detail",
    ),
    path(
        "goals/<uuid:goal_id>/journey/activities/<uuid:activity_id>/",
        JourneyActivityDetailView.as_view(),
        name="journey-activity-detail",
    ),
    path(
        "goals/<uuid:goal_id>/journey/activities/<uuid:activity_id>/progress/",
        JourneyActivityProgressView.as_view(),
        name="journey-activity-progress",
    ),
    path(
        "goals/<uuid:goal_id>/journey/activities/<uuid:activity_id>/lesson/generate/",
        JourneyActivityLessonGenerateView.as_view(),
        name="journey-activity-lesson-generate",
    ),
]
