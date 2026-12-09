import uuid

from rest_framework import status
from rest_framework.test import APITestCase

from accounts.models import User

from .models import Goal, OnboardingResponse


class OnboardingSessionApiTests(APITestCase):
    endpoint = "/api/v1/onboarding/session/"

    def setUp(self):
        self.learner = User.objects.create_user(email="learner@example.com")
        self.other = User.objects.create_user(email="other@example.com")
        self.draft_id = uuid.uuid4()

    def payload(self, **overrides):
        data = {
            "client_draft_id": str(self.draft_id),
            "goal": "I want to learn data analysis by building a useful dashboard",
            "responses": [
                {
                    "question_key": "starting_point",
                    "question": "Where are you starting from?",
                    "answer": "Brand new",
                    "choice": "brand_new",
                    "question_definition": {
                        "key": "starting_point",
                        "prompt": "Where are you starting from?",
                        "hint": "Choose the closest fit.",
                        "options": [
                            {"value": "brand_new", "label": "Brand new"},
                            {
                                "value": "some_experience",
                                "label": "Some experience",
                            },
                        ],
                    },
                }
            ],
            "current_step": 1,
            "state": "awaiting",
            "interpretation": {
                "desired_outcome": "Build a useful dashboard",
                "skill_area": "Data analysis",
                "starting_point": "Brand new",
                "time_available": None,
                "preferred_approach": None,
                "constraints": [],
                "deadline": None,
            },
            "missing_fields": ["time_available", "preferred_approach"],
            "current_question": {
                "key": "time_available",
                "prompt": "What rhythm fits your life?",
                "hint": "Choose a starting pace.",
                "options": [
                    {"value": "daily", "label": "A little each day"},
                    {"value": "weekends", "label": "Weekend deep dives"},
                ],
            },
        }
        data.update(overrides)
        return data

    def test_session_requires_authentication(self):
        response = self.client.get(self.endpoint)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_put_is_idempotent_and_replaces_the_saved_snapshot(self):
        self.client.force_authenticate(self.learner)
        created = self.client.put(self.endpoint, self.payload(), format="json")
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Goal.objects.count(), 1)
        self.assertEqual(OnboardingResponse.objects.count(), 1)

        complete = self.payload(
            goal="I want to learn data analysis and build a team dashboard",
            responses=[],
            current_step=3,
            state="complete",
            missing_fields=[],
            current_question=None,
        )
        updated = self.client.put(self.endpoint, complete, format="json")

        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertEqual(Goal.objects.count(), 1)
        self.assertEqual(OnboardingResponse.objects.count(), 0)
        goal = Goal.objects.get()
        self.assertEqual(goal.status, Goal.Status.READY)
        self.assertEqual(goal.description, complete["goal"])

    def test_get_resumes_the_latest_session_for_only_its_owner(self):
        self.client.force_authenticate(self.learner)
        self.client.put(self.endpoint, self.payload(), format="json")

        resumed = self.client.get(self.endpoint)
        self.assertEqual(resumed.status_code, status.HTTP_200_OK)
        self.assertEqual(resumed.data["client_draft_id"], str(self.draft_id))
        self.assertEqual(resumed.data["state"], "awaiting")
        self.assertEqual(resumed.data["responses"][0]["choice"], "brand_new")
        self.assertEqual(
            resumed.data["current_question"]["key"], "time_available"
        )

        self.client.force_authenticate(self.other)
        hidden = self.client.get(self.endpoint)
        self.assertEqual(hidden.status_code, status.HTTP_204_NO_CONTENT)

    def test_get_can_resume_a_specific_owned_goal(self):
        older = Goal.objects.create(
            learner=self.learner,
            title="Older creative goal",
            description="I want to learn pottery by making a useful breakfast bowl",
            desired_outcome="Make a useful breakfast bowl",
            skill_area="Pottery",
            status=Goal.Status.CLARIFYING,
            onboarding_state={"state": "awaiting", "current_step": 0},
        )
        Goal.objects.create(
            learner=self.learner,
            title="Newer goal",
            description="I want to learn a newer and completely different skill",
            status=Goal.Status.DRAFT,
        )
        self.client.force_authenticate(self.learner)

        resumed = self.client.get(f"{self.endpoint}?goal={older.id}")

        self.assertEqual(resumed.status_code, status.HTTP_200_OK)
        self.assertEqual(resumed.data["goal_id"], str(older.id))
        self.assertEqual(resumed.data["goal"], older.description)

        self.client.force_authenticate(self.other)
        hidden = self.client.get(f"{self.endpoint}?goal={older.id}")
        self.assertEqual(hidden.status_code, status.HTTP_404_NOT_FOUND)

    def test_get_rejects_unknown_query_fields(self):
        self.client.force_authenticate(self.learner)
        response = self.client.get(f"{self.endpoint}?unexpected=true")
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["error"]["code"], "validation_error")

    def test_same_client_uuid_is_isolated_per_learner(self):
        self.client.force_authenticate(self.learner)
        self.client.put(self.endpoint, self.payload(), format="json")
        self.client.force_authenticate(self.other)
        created = self.client.put(self.endpoint, self.payload(), format="json")

        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Goal.objects.filter(client_draft_id=self.draft_id).count(), 2)

    def test_invalid_state_shape_uses_the_standard_error_envelope(self):
        self.client.force_authenticate(self.learner)
        response = self.client.put(
            self.endpoint,
            self.payload(state="complete"),
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["error"]["code"], "validation_error")
