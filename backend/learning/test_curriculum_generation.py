import uuid
from types import SimpleNamespace
from unittest.mock import Mock, patch

from django.core.cache import cache
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework.throttling import ScopedRateThrottle

from accounts.models import User

from .models import Activity, CurriculumPlan, Exercise, Goal, Milestone, PlanVersion, Resource
from .services.curriculum_generation import (
    CurriculumProviderConfigurationError,
    CurriculumProviderIncompleteError,
    CurriculumProviderOutputError,
    CurriculumProviderQuotaError,
    CurriculumProviderRateLimitError,
    CurriculumProviderRefusalError,
    CurriculumProviderTimeoutError,
    CurriculumProviderUnavailableError,
    DeterministicCurriculumGenerationProvider,
    OpenAICurriculumGenerationProvider,
)
from .services.curriculum_planning import generate_curriculum_version


def ready_goal(learner, **overrides):
    values = {
        "learner": learner,
        "title": "Learn practical data analysis",
        "description": "I want to learn data analysis by building a useful dashboard",
        "desired_outcome": "Build a useful dashboard from a real dataset",
        "skill_area": "Data analysis",
        "starting_point": "Comfortable with spreadsheets",
        "time_available": "Three sessions a week",
        "preferred_approach": "Build small projects",
        "constraints": {"items": ["Use free tools"]},
        "status": Goal.Status.READY,
    }
    values.update(overrides)
    return Goal.objects.create(**values)


@override_settings(CURRICULUM_GENERATION_PROVIDER="deterministic")
class CurriculumApiTests(APITestCase):
    def setUp(self):
        cache.clear()
        self.learner = User.objects.create_user(email="learner@example.com")
        self.other = User.objects.create_user(email="other@example.com")
        self.goal = ready_goal(self.learner)
        self.generate_url = f"/api/v1/goals/{self.goal.id}/curriculum/generate/"

    def payload(self, **overrides):
        data = {
            "request_id": str(uuid.uuid4()),
            "base_version_id": None,
            "change_request": None,
        }
        data.update(overrides)
        return data

    def generate(self, payload=None):
        self.client.force_authenticate(self.learner)
        return self.client.post(
            self.generate_url,
            payload or self.payload(),
            format="json",
        )

    def test_generation_requires_authentication_and_hides_other_accounts(self):
        anonymous = self.client.post(self.generate_url, self.payload(), format="json")
        self.assertEqual(anonymous.status_code, status.HTTP_401_UNAUTHORIZED)

        self.client.force_authenticate(self.other)
        hidden = self.client.post(self.generate_url, self.payload(), format="json")
        self.assertEqual(hidden.status_code, status.HTTP_404_NOT_FOUND)

    def test_generation_rejects_incomplete_goals_and_unknown_request_fields(self):
        self.goal.status = Goal.Status.CLARIFYING
        self.goal.save(update_fields=("status", "updated_at"))
        not_ready = self.generate()
        self.assertEqual(not_ready.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(not_ready.data["error"]["code"], "goal_not_ready")

        self.goal.status = Goal.Status.READY
        self.goal.save(update_fields=("status", "updated_at"))
        invalid = self.generate(self.payload(unexpected=True))
        self.assertEqual(invalid.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(invalid.data["error"]["code"], "validation_error")

    def test_generation_persists_a_normalized_draft_without_resource_urls(self):
        response = self.generate()

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        selected = response.data["plan"]["selected_version"]
        self.assertEqual(selected["status"], PlanVersion.Status.DRAFT)
        self.assertEqual(len(selected["milestones"]), 2)
        self.assertGreater(len(selected["milestones"][0]["activities"][0]["expected_evidence"]), 0)
        self.assertGreater(len(selected["milestones"][0]["activities"][0]["resource_searches"]), 0)
        self.assertEqual(CurriculumPlan.objects.count(), 1)
        self.assertEqual(PlanVersion.objects.count(), 1)
        self.assertEqual(Milestone.objects.count(), 2)
        self.assertEqual(Activity.objects.count(), 4)
        self.assertEqual(Exercise.objects.count(), 3)
        self.assertEqual(Resource.objects.count(), 0)
        version = PlanVersion.objects.get()
        self.assertEqual(version.goal_snapshot["desired_outcome"], self.goal.desired_outcome)
        self.assertNotIn("email", version.goal_snapshot)

    def test_request_ids_are_idempotent(self):
        request_id = str(uuid.uuid4())
        first = self.generate(self.payload(request_id=request_id))
        second = self.generate(self.payload(request_id=request_id))

        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(
            first.data["plan"]["selected_version"]["id"],
            second.data["plan"]["selected_version"]["id"],
        )
        self.assertEqual(PlanVersion.objects.count(), 1)

    def test_draft_supersession_activation_and_reactivation_keep_history(self):
        first = self.generate()
        first_id = first.data["plan"]["selected_version"]["id"]
        second = self.generate(
            self.payload(base_version_id=first_id, change_request="Add more visual practice")
        )
        second_id = second.data["plan"]["selected_version"]["id"]
        self.assertEqual(PlanVersion.objects.get(id=first_id).status, PlanVersion.Status.SUPERSEDED)

        activate_second = self.client.post(
            f"/api/v1/goals/{self.goal.id}/curriculum/versions/{second_id}/activate/",
            {},
            format="json",
        )
        self.assertEqual(activate_second.status_code, status.HTTP_200_OK)
        self.goal.refresh_from_db()
        self.assertEqual(self.goal.status, Goal.Status.PLANNED)
        self.assertEqual(
            activate_second.data["plan"]["active_version_id"], second_id
        )

        third = self.generate(
            self.payload(base_version_id=second_id, change_request="Make it more concise")
        )
        third_id = third.data["plan"]["selected_version"]["id"]
        self.assertEqual(PlanVersion.objects.get(id=second_id).status, PlanVersion.Status.PUBLISHED)
        self.assertEqual(PlanVersion.objects.get(id=third_id).status, PlanVersion.Status.DRAFT)

        reactivate_first = self.client.post(
            f"/api/v1/goals/{self.goal.id}/curriculum/versions/{first_id}/activate/",
            {},
            format="json",
        )
        self.assertEqual(reactivate_first.status_code, status.HTTP_200_OK)
        self.assertEqual(reactivate_first.data["plan"]["active_version_id"], first_id)
        self.assertEqual(len(reactivate_first.data["plan"]["versions"]), 3)
        self.assertEqual(PlanVersion.objects.get(id=first_id).status, PlanVersion.Status.PUBLISHED)
        self.assertEqual(PlanVersion.objects.get(id=second_id).status, PlanVersion.Status.SUPERSEDED)

    def test_versions_can_be_inspected_and_bad_versions_are_hidden(self):
        created = self.generate()
        version_id = created.data["plan"]["selected_version"]["id"]
        detail = self.client.get(
            f"/api/v1/goals/{self.goal.id}/curriculum/?version={version_id}"
        )
        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(detail.data["plan"]["selected_version"]["id"], version_id)

        missing = self.client.get(
            f"/api/v1/goals/{self.goal.id}/curriculum/?version={uuid.uuid4()}"
        )
        self.assertEqual(missing.status_code, status.HTTP_404_NOT_FOUND)

    def test_generation_is_throttled(self):
        with patch.dict(
            ScopedRateThrottle.THROTTLE_RATES,
            {"curriculum_generation": "1/hour"},
        ):
            first = self.generate()
            second = self.generate()
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertEqual(second.data["error"]["code"], "throttled")
        cache.clear()

    def test_provider_errors_use_stable_envelopes_and_create_no_records(self):
        cases = [
            (CurriculumProviderConfigurationError, 503, "curriculum_generation_not_configured"),
            (CurriculumProviderRefusalError, 422, "curriculum_generation_refused"),
            (CurriculumProviderIncompleteError, 502, "curriculum_generation_incomplete"),
            (CurriculumProviderOutputError, 502, "invalid_curriculum"),
            (CurriculumProviderTimeoutError, 504, "curriculum_generation_timeout"),
            (CurriculumProviderQuotaError, 503, "curriculum_provider_quota_exhausted"),
            (CurriculumProviderRateLimitError, 503, "curriculum_provider_rate_limited"),
            (CurriculumProviderUnavailableError, 503, "curriculum_generation_unavailable"),
        ]
        self.client.force_authenticate(self.learner)
        for error_class, expected_status, code in cases:
            cache.clear()
            provider = Mock()
            provider.generate.side_effect = error_class("safe failure")
            with patch(
                "learning.services.curriculum_planning.get_curriculum_generation_provider",
                return_value=provider,
            ):
                response = self.client.post(
                    self.generate_url,
                    self.payload(),
                    format="json",
                )
            self.assertEqual(response.status_code, expected_status)
            self.assertEqual(response.data["error"]["code"], code)
        self.assertEqual(CurriculumPlan.objects.count(), 0)
        self.assertEqual(PlanVersion.objects.count(), 0)


class CurriculumPersistenceAtomicityTests(TestCase):
    def test_persistence_failure_rolls_back_the_entire_version(self):
        learner = User.objects.create_user(email="atomic@example.com")
        goal = ready_goal(learner)
        provider = DeterministicCurriculumGenerationProvider()

        with patch("learning.services.curriculum_planning.Exercise.objects.create", side_effect=RuntimeError("database failure")):
            with self.assertRaises(RuntimeError):
                generate_curriculum_version(
                    goal=goal,
                    request_id=uuid.uuid4(),
                    provider=provider,
                )

        self.assertEqual(CurriculumPlan.objects.count(), 0)
        self.assertEqual(PlanVersion.objects.count(), 0)
        self.assertEqual(Milestone.objects.count(), 0)
        self.assertEqual(Activity.objects.count(), 0)
        self.assertEqual(Exercise.objects.count(), 0)


class FakeResponses:
    def __init__(self, results):
        self.results = list(results)
        self.calls = []

    def parse(self, **kwargs):
        self.calls.append(kwargs)
        result = self.results.pop(0)
        if isinstance(result, Exception):
            raise result
        return result


class APITimeoutError(Exception):
    pass


class RateLimitError(Exception):
    pass


@override_settings(
    OPENAI_API_KEY="test-key",
    CURRICULUM_MODEL="gpt-6-sol",
    CURRICULUM_REASONING_EFFORT="medium",
    CURRICULUM_MAX_OUTPUT_TOKENS=12000,
)
class OpenAICurriculumProviderTests(TestCase):
    def setUp(self):
        deterministic = DeterministicCurriculumGenerationProvider()
        self.draft = deterministic.generate(
            goal_id="goal-id",
            goal_snapshot={
                "desired_outcome": "Build a dashboard",
                "skill_area": "Data analysis",
                "time_available": "Weekends",
            },
            base_version=None,
            change_request="",
        ).draft
        self.snapshot = {
            "desired_outcome": "Build a dashboard",
            "skill_area": "Data analysis",
            "starting_point": "Beginner",
            "time_available": "Weekends",
            "preferred_approach": "Projects",
            "constraints": [],
            "deadline": None,
        }

    def generate(self, results):
        responses = FakeResponses(results)
        provider = OpenAICurriculumGenerationProvider(
            client=SimpleNamespace(responses=responses)
        )
        result = provider.generate(
            goal_id="goal-id",
            goal_snapshot=self.snapshot,
            base_version=None,
            change_request="",
        )
        return result, responses

    def test_openai_uses_structured_outputs_without_storage(self):
        response = SimpleNamespace(
            status="completed",
            output_parsed=self.draft,
            output=[],
            _request_id="req_123",
        )
        with self.assertLogs("learning.services.curriculum_generation", level="INFO") as logs:
            result, responses = self.generate([response])

        self.assertEqual(result.draft.title, self.draft.title)
        call = responses.calls[0]
        self.assertEqual(call["model"], "gpt-6-sol")
        self.assertEqual(call["reasoning"], {"effort": "medium"})
        self.assertIs(call["text_format"], type(self.draft))
        self.assertFalse(call["store"])
        self.assertNotIn("email", call["input"][1]["content"])
        self.assertNotIn("Build a dashboard", " ".join(logs.output))

    def test_invalid_output_is_retried_once(self):
        invalid = SimpleNamespace(
            status="completed",
            output_parsed={"schema_version": "1.0"},
            output=[],
            _request_id="req_bad",
        )
        valid = SimpleNamespace(
            status="completed",
            output_parsed=self.draft,
            output=[],
            _request_id="req_good",
        )
        result, responses = self.generate([invalid, valid])
        self.assertEqual(result.draft.title, self.draft.title)
        self.assertEqual(len(responses.calls), 2)

    def test_repeated_invalid_output_fails_after_one_retry(self):
        invalid = SimpleNamespace(
            status="completed",
            output_parsed={"schema_version": "1.0"},
            output=[],
            _request_id="req_bad",
        )
        responses = FakeResponses([invalid, invalid])
        provider = OpenAICurriculumGenerationProvider(
            client=SimpleNamespace(responses=responses)
        )
        with self.assertRaises(CurriculumProviderOutputError):
            provider.generate(
                goal_id="goal-id",
                goal_snapshot=self.snapshot,
                base_version=None,
                change_request="",
            )
        self.assertEqual(len(responses.calls), 2)

    def test_refusal_incomplete_timeout_and_rate_limit_are_not_retried(self):
        refusal = SimpleNamespace(
            status="completed",
            output_parsed=None,
            output=[SimpleNamespace(content=[SimpleNamespace(refusal="No")])],
            _request_id="req_refusal",
        )
        incomplete = SimpleNamespace(
            status="incomplete",
            output_parsed=None,
            output=[],
            _request_id="req_incomplete",
        )
        cases = [
            (refusal, CurriculumProviderRefusalError),
            (incomplete, CurriculumProviderIncompleteError),
            (APITimeoutError("late"), CurriculumProviderTimeoutError),
            (RateLimitError("busy"), CurriculumProviderRateLimitError),
        ]
        for raw, expected in cases:
            responses = FakeResponses([raw])
            provider = OpenAICurriculumGenerationProvider(
                client=SimpleNamespace(responses=responses)
            )
            with self.assertRaises(expected):
                provider.generate(
                    goal_id="goal-id",
                    goal_snapshot=self.snapshot,
                    base_version=None,
                    change_request="",
                )
            self.assertEqual(len(responses.calls), 1)

    def test_exhausted_credits_are_not_reported_as_temporary_rate_limits(self):
        exhausted = RateLimitError("no credits")
        exhausted.code = "credit_balance_exhausted"
        responses = FakeResponses([exhausted])
        provider = OpenAICurriculumGenerationProvider(
            client=SimpleNamespace(responses=responses)
        )

        with self.assertRaises(CurriculumProviderQuotaError):
            provider.generate(
                goal_id="goal-id",
                goal_snapshot=self.snapshot,
                base_version=None,
                change_request="",
            )

        self.assertEqual(len(responses.calls), 1)
