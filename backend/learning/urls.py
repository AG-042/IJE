from django.urls import path

from .views import GoalInterpretationView, OnboardingSessionView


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
]
