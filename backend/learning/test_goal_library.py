from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User

from .models import Goal
from .services.journey_workspace import update_activity_progress
from .test_journey_workspace import active_journey


class GoalLibraryApiTests(APITestCase):
    endpoint = "/api/v1/goals/"

    def setUp(self):
        self.learner = User.objects.create_user(email="library@example.com")
        self.other = User.objects.create_user(email="other-library@example.com")
        self.goal, _, _, self.first, _ = active_journey(self.learner)
        update_activity_progress(
            goal=self.goal,
            activity_id=self.first.id,
            action="complete",
        )
        self.ready = Goal.objects.create(
            learner=self.learner,
            title="Learn portrait photography",
            description="Learn portrait photography with natural light",
            desired_outcome="Take a strong natural-light portrait",
            skill_area="Photography",
            status=Goal.Status.READY,
        )
        self.archived = Goal.objects.create(
            learner=self.learner,
            title="Archived idea",
            description="An idea saved for later",
            status=Goal.Status.ARCHIVED,
        )
        Goal.objects.create(
            learner=self.other,
            title="Someone else's goal",
            description="This must remain private",
        )

    def test_library_requires_authentication(self):
        self.assertEqual(
            self.client.get(self.endpoint).status_code,
            status.HTTP_401_UNAUTHORIZED,
        )

    def test_library_returns_every_owned_goal_with_active_progress(self):
        self.client.force_authenticate(self.learner)
        response = self.client.get(self.endpoint)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        goals = response.data["goals"]
        self.assertEqual(len(goals), 3)
        self.assertNotIn("Someone else's goal", [item["title"] for item in goals])

        planned = next(item for item in goals if item["goal_id"] == str(self.goal.id))
        self.assertEqual(planned["journey"]["progress"]["completed_activities"], 1)
        self.assertEqual(planned["journey"]["progress"]["total_activities"], 2)
        self.assertEqual(planned["journey"]["progress"]["percent_complete"], 50)
        self.assertIsNotNone(planned["journey"]["progress"]["last_accessed_at"])

        ready = next(item for item in goals if item["goal_id"] == str(self.ready.id))
        self.assertIsNone(ready["journey"])
        self.assertEqual(ready["status"], Goal.Status.READY)
        archived = next(item for item in goals if item["goal_id"] == str(self.archived.id))
        self.assertEqual(archived["status"], Goal.Status.ARCHIVED)
