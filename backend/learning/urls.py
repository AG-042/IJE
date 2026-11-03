from django.urls import path

from .views import GoalInterpretationView


app_name = "learning"

urlpatterns = [
    path(
        "onboarding/interpret/",
        GoalInterpretationView.as_view(),
        name="goal-interpretation",
    ),
]
