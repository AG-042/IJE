import uuid

from django.test import TestCase
from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User

from .models import (
    Activity,
    ActivityProgress,
    CurriculumPlan,
    Exercise,
    Goal,
    Milestone,
    PlanVersion,
)
from .services.journey_workspace import update_activity_progress


def active_journey(learner, *, goal=None, version_number=1):
    goal = goal or Goal.objects.create(
        learner=learner,
        title="Ship a small website",
        description="Learn how to deploy my website",
        desired_outcome="Publish a working website",
        skill_area="Web deployment",
        status=Goal.Status.PLANNED,
    )
    plan = CurriculumPlan.objects.create(
        learner=learner,
        goal=goal,
        title="Ship your website",
        description="A practical route from local code to a live site.",
    )
    version = PlanVersion.objects.create(
        learner=learner,
        plan=plan,
        version_number=version_number,
        status=PlanVersion.Status.PUBLISHED,
        title="Ship your website",
        summary="A practical route from local code to a live site.",
        learning_outcomes=["Choose a suitable host", "Publish and verify the site"],
    )
    milestone = Milestone.objects.create(
        learner=learner,
        plan_version=version,
        stable_key="prepare",
        title="Prepare to publish",
        objective="Understand the project and choose a host.",
        position=1,
    )
    first = Activity.objects.create(
        learner=learner,
        plan_version=version,
        milestone=milestone,
        stable_key="inspect-project",
        title="Inspect your project",
        objective="Identify the framework and build command.",
        instructions="Open the project and locate its build configuration.",
        kind=Activity.Kind.LESSON,
        position=1,
        estimated_minutes=20,
        evidence_requirements=[
            {
                "key": "project-notes",
                "kind": "note",
                "description": "A short project summary",
                "success_criteria": ["Names the framework"],
            }
        ],
    )
    second = Activity.objects.create(
        learner=learner,
        plan_version=version,
        milestone=milestone,
        stable_key="publish-site",
        title="Publish the site",
        objective="Deploy the project to a suitable host.",
        instructions="Connect the repository and run the first deployment.",
        kind=Activity.Kind.PROJECT,
        position=2,
        estimated_minutes=45,
        evidence_requirements=[],
    )
    Exercise.objects.create(
        learner=learner,
        activity=second,
        stable_key="deployment-check",
        title="Deployment check",
        instructions="Open the live URL and verify the main flow.",
        rubric=[{"key": "works", "label": "Works", "description": "Loads", "evidence_key": "url", "weight_percent": 100}],
        evidence_keys=["url"],
        position=1,
    )
    plan.active_version = version
    plan.save(update_fields=("active_version", "updated_at"))
    return goal, plan, version, first, second


class JourneyWorkspaceApiTests(APITestCase):
    def setUp(self):
        self.learner = User.objects.create_user(email="journey@example.com")
        self.other = User.objects.create_user(email="other-journey@example.com")
        self.goal, self.plan, self.version, self.first, self.second = active_journey(
            self.learner
        )
        self.url = f"/api/v1/goals/{self.goal.id}/journey/"

    def test_journey_requires_authentication_and_hides_other_accounts(self):
        self.assertEqual(self.client.get(self.url).status_code, status.HTTP_401_UNAUTHORIZED)
        self.client.force_authenticate(self.other)
        self.assertEqual(self.client.get(self.url).status_code, status.HTTP_404_NOT_FOUND)

    def test_journey_returns_ordered_active_plan_and_initial_current_activity(self):
        self.client.force_authenticate(self.learner)
        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        journey = response.data["journey"]
        self.assertEqual(journey["version_id"], str(self.version.id))
        self.assertEqual(journey["progress"]["current_activity_id"], str(self.first.id))
        self.assertEqual(journey["progress"]["percent_complete"], 0)
        activities = journey["milestones"][0]["activities"]
        self.assertEqual([item["title"] for item in activities], ["Inspect your project", "Publish the site"])
        self.assertTrue(activities[0]["progress"]["is_current"])
        self.assertEqual(activities[1]["progress"]["status"], "not_started")

    def test_unactivated_goal_returns_stable_not_ready_error(self):
        self.plan.active_version = None
        self.plan.save(update_fields=("active_version", "updated_at"))
        self.client.force_authenticate(self.learner)

        response = self.client.get(self.url)

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data["error"]["code"], "journey_not_ready")

    def test_activity_detail_contains_brief_navigation_and_empty_lesson_handoff(self):
        self.client.force_authenticate(self.learner)
        response = self.client.get(
            f"{self.url}activities/{self.second.id}/"
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["activity"]["instructions"], self.second.instructions)
        self.assertEqual(len(response.data["activity"]["exercises"]), 1)
        self.assertNotIn("resource_searches", response.data["activity"])
        self.assertNotIn("lesson_content", response.data["activity"])
        self.assertEqual(
            response.data["activity"]["lesson"],
            {
                "available": False,
                "content": None,
                "schema_version": None,
                "generated_at": None,
            },
        )
        self.assertEqual(response.data["activity"]["resources"], [])
        self.assertEqual(
            response.data["navigation"]["previous_activity_id"], str(self.first.id)
        )
        self.assertIsNone(response.data["navigation"]["next_activity_id"])

    def test_activity_outside_active_version_is_hidden(self):
        old_version = PlanVersion.objects.create(
            learner=self.learner,
            plan=self.plan,
            version_number=2,
            status=PlanVersion.Status.SUPERSEDED,
            title="Old route",
        )
        old_milestone = Milestone.objects.create(
            learner=self.learner,
            plan_version=old_version,
            title="Old milestone",
            objective="Old objective",
            position=1,
        )
        old_activity = Activity.objects.create(
            learner=self.learner,
            plan_version=old_version,
            milestone=old_milestone,
            title="Old activity",
            objective="Old objective",
            position=1,
        )
        self.client.force_authenticate(self.learner)

        response = self.client.get(f"{self.url}activities/{old_activity.id}/")

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_progress_actions_are_strict_idempotent_and_do_not_regress_completion(self):
        self.client.force_authenticate(self.learner)
        progress_url = f"{self.url}activities/{self.first.id}/progress/"

        started = self.client.post(progress_url, {"action": "start"}, format="json")
        progress = ActivityProgress.objects.get(activity=self.first)
        original_started_at = progress.started_at
        self.assertEqual(started.status_code, status.HTTP_200_OK)
        self.assertEqual(started.data["activity"]["progress"]["status"], "in_progress")

        repeated = self.client.post(progress_url, {"action": "start"}, format="json")
        progress.refresh_from_db()
        self.assertEqual(repeated.status_code, status.HTTP_200_OK)
        self.assertEqual(progress.started_at, original_started_at)

        completed = self.client.post(progress_url, {"action": "complete"}, format="json")
        progress.refresh_from_db()
        original_completed_at = progress.completed_at
        self.assertEqual(completed.data["journey"]["progress"]["percent_complete"], 50)
        self.assertEqual(progress.percent_complete, 100)

        self.client.post(progress_url, {"action": "start"}, format="json")
        progress.refresh_from_db()
        self.assertEqual(progress.status, ActivityProgress.Status.COMPLETED)
        self.assertEqual(progress.completed_at, original_completed_at)

        invalid = self.client.post(progress_url, {"action": "pause"}, format="json")
        extra = self.client.post(progress_url, {"action": "start", "extra": True}, format="json")
        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(extra.status_code, status.HTTP_400_BAD_REQUEST)

    def test_most_recent_in_progress_is_current_then_all_complete_has_no_current(self):
        update_activity_progress(goal=self.goal, activity_id=self.first.id, action="start")
        update_activity_progress(goal=self.goal, activity_id=self.second.id, action="start")
        self.client.force_authenticate(self.learner)

        current = self.client.get(self.url)
        self.assertEqual(current.data["journey"]["progress"]["current_activity_id"], str(self.second.id))

        self.client.post(f"{self.url}activities/{self.first.id}/progress/", {"action": "complete"}, format="json")
        finished = self.client.post(f"{self.url}activities/{self.second.id}/progress/", {"action": "complete"}, format="json")
        self.assertTrue(finished.data["journey"]["progress"]["is_complete"])
        self.assertIsNone(finished.data["journey"]["progress"]["current_activity_id"])


class JourneyVersionIsolationTests(TestCase):
    def test_reactivating_a_version_restores_its_own_progress(self):
        learner = User.objects.create_user(email="versions@example.com")
        goal, plan, first_version, first_activity, _ = active_journey(learner)
        update_activity_progress(goal=goal, activity_id=first_activity.id, action="complete")

        first_version.status = PlanVersion.Status.SUPERSEDED
        first_version.save(update_fields=("status", "updated_at"))
        second = PlanVersion.objects.create(
            learner=learner,
            plan=plan,
            version_number=2,
            status=PlanVersion.Status.PUBLISHED,
            title="New route",
        )
        plan.active_version = second
        plan.save(update_fields=("active_version", "updated_at"))

        first_version.status = PlanVersion.Status.PUBLISHED
        first_version.save(update_fields=("status", "updated_at"))
        second.status = PlanVersion.Status.SUPERSEDED
        second.save(update_fields=("status", "updated_at"))
        plan.active_version = first_version
        plan.save(update_fields=("active_version", "updated_at"))

        from .services.journey_workspace import get_journey

        journey = get_journey(goal)
        self.assertEqual(journey["journey"]["progress"]["completed_activities"], 1)
