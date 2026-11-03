from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction
from django.test import TestCase

from accounts.models import User

from .models import (
    Activity,
    ActivityProgress,
    Competency,
    CompetencyEvidence,
    CurriculumPlan,
    Exercise,
    Feedback,
    Goal,
    LearnerProfile,
    Milestone,
    OnboardingResponse,
    PlanVersion,
    Submission,
)


class LearningModelTests(TestCase):
    def setUp(self):
        self.learner = User.objects.create_user(email="learner@example.com")
        self.other_learner = User.objects.create_user(email="other@example.com")
        self.profile = LearnerProfile.objects.create(
            user=self.learner,
            display_name="Test Learner",
        )
        self.goal = Goal.objects.create(
            learner=self.learner,
            title="Learn data analysis",
            description="Build practical data analysis skills.",
        )
        self.plan = CurriculumPlan.objects.create(
            learner=self.learner,
            goal=self.goal,
            title="Data analysis journey",
        )
        self.version_one = PlanVersion.objects.create(
            learner=self.learner,
            plan=self.plan,
            version_number=1,
            status=PlanVersion.Status.PUBLISHED,
        )
        self.milestone_one = Milestone.objects.create(
            learner=self.learner,
            plan_version=self.version_one,
            title="Foundations",
            objective="Understand the core tools.",
            position=1,
        )
        self.activity_one = Activity.objects.create(
            learner=self.learner,
            plan_version=self.version_one,
            milestone=self.milestone_one,
            title="Explore a dataset",
            objective="Load and inspect structured data.",
            position=1,
        )

    def test_versioned_plans_keep_old_activities_and_progress(self):
        first_progress = ActivityProgress.objects.create(
            learner=self.learner,
            activity=self.activity_one,
            status=ActivityProgress.Status.COMPLETED,
            percent_complete=100,
        )
        version_two = PlanVersion.objects.create(
            learner=self.learner,
            plan=self.plan,
            version_number=2,
            status=PlanVersion.Status.PUBLISHED,
            change_summary="Add a project-based path.",
        )
        milestone_two = Milestone.objects.create(
            learner=self.learner,
            plan_version=version_two,
            title="Applied analysis",
            objective="Use analysis in a project.",
            position=1,
        )
        activity_two = Activity.objects.create(
            learner=self.learner,
            plan_version=version_two,
            milestone=milestone_two,
            title="Complete a project",
            objective="Answer a practical question with data.",
            position=1,
        )
        second_progress = ActivityProgress.objects.create(
            learner=self.learner,
            activity=activity_two,
            status=ActivityProgress.Status.IN_PROGRESS,
            percent_complete=25,
        )

        self.plan.active_version = version_two
        self.plan.full_clean()
        self.plan.save(update_fields=("active_version", "updated_at"))
        self.version_one.status = PlanVersion.Status.SUPERSEDED
        self.version_one.save(update_fields=("status", "updated_at"))

        self.assertEqual(self.plan.versions.count(), 2)
        self.assertEqual(self.plan.active_version, version_two)
        self.assertTrue(Activity.objects.filter(pk=self.activity_one.pk).exists())
        self.assertTrue(ActivityProgress.objects.filter(pk=first_progress.pk).exists())
        self.assertTrue(ActivityProgress.objects.filter(pk=second_progress.pk).exists())

    def test_cross_learner_relationship_is_rejected(self):
        response = OnboardingResponse(
            learner=self.other_learner,
            goal=self.goal,
            question_key="experience",
            question="What experience do you have?",
            answer="None",
        )

        with self.assertRaises(ValidationError) as error:
            response.full_clean()

        self.assertIn("goal", error.exception.message_dict)

    def test_activity_cannot_reference_a_milestone_from_another_version(self):
        version_two = PlanVersion.objects.create(
            learner=self.learner,
            plan=self.plan,
            version_number=2,
        )
        milestone_two = Milestone.objects.create(
            learner=self.learner,
            plan_version=version_two,
            title="Second version milestone",
            objective="A revised objective.",
            position=1,
        )
        activity = Activity(
            learner=self.learner,
            plan_version=self.version_one,
            milestone=milestone_two,
            title="Invalid activity",
            objective="This should fail validation.",
            position=2,
        )

        with self.assertRaises(ValidationError) as error:
            activity.full_clean()

        self.assertIn("milestone", error.exception.message_dict)

    def test_plan_version_numbers_are_unique_per_plan(self):
        with self.assertRaises(IntegrityError), transaction.atomic():
            PlanVersion.objects.create(
                learner=self.learner,
                plan=self.plan,
                version_number=1,
            )

    def test_feedback_versions_preserve_submission_history(self):
        exercise = Exercise.objects.create(
            learner=self.learner,
            activity=self.activity_one,
            title="Dataset observations",
            instructions="Describe three useful observations.",
            position=1,
        )
        submission = Submission.objects.create(
            learner=self.learner,
            exercise=exercise,
            attempt_number=1,
            content="Three observations with supporting values.",
        )
        Feedback.objects.create(
            learner=self.learner,
            submission=submission,
            version_number=1,
            summary="Good initial evidence.",
        )
        Feedback.objects.create(
            learner=self.learner,
            submission=submission,
            version_number=2,
            summary="Revised feedback with clearer next steps.",
        )

        self.assertEqual(submission.feedback_versions.count(), 2)
        self.assertEqual(
            list(
                submission.feedback_versions.values_list("version_number", flat=True)
            ),
            [2, 1],
        )

    def test_competency_evidence_requires_an_activity_or_submission(self):
        competency = Competency.objects.create(
            learner=self.learner,
            plan_version=self.version_one,
            name="Inspect structured data",
            description="Can identify columns, types, and missing values.",
        )
        evidence = CompetencyEvidence(
            learner=self.learner,
            competency=competency,
            kind=CompetencyEvidence.Kind.OBSERVATION,
            description="No linked evidence yet.",
        )

        with self.assertRaises(ValidationError):
            evidence.full_clean()
