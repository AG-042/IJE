from django.contrib import admin

from .models import (
    Activity,
    ActivityProgress,
    Competency,
    CompetencyEvidence,
    Conversation,
    CurriculumPlan,
    Exercise,
    Feedback,
    Goal,
    LearnerProfile,
    Message,
    Milestone,
    OnboardingResponse,
    PlanVersion,
    Resource,
    Submission,
)


admin.site.register(
    (
        LearnerProfile,
        Goal,
        OnboardingResponse,
        CurriculumPlan,
        PlanVersion,
        Milestone,
        Activity,
        Resource,
        Conversation,
        Message,
        Exercise,
        Submission,
        Feedback,
        ActivityProgress,
        Competency,
        CompetencyEvidence,
    )
)
