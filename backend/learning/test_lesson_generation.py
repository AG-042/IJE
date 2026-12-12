import uuid
from types import SimpleNamespace
from unittest.mock import patch

from django.core.cache import cache
from django.test import TestCase, override_settings
from django.utils import timezone
from pydantic import ValidationError
from rest_framework import status
from rest_framework.test import APITestCase
from rest_framework.throttling import ScopedRateThrottle

from accounts.models import User
from accounts.pilot import PilotLimitReached

from .models import Activity, Resource
from .services.lesson_content import generate_activity_lesson, lesson_generation_context
from .services.lesson_generation import (
    DeterministicLessonGenerationProvider,
    LessonDraft,
    LessonProviderConfigurationError,
    LessonProviderIncompleteError,
    LessonProviderOutputError,
    LessonProviderRateLimitError,
    LessonProviderRefusalError,
    LessonProviderTimeoutError,
    LessonProviderUnavailableError,
    OpenAILessonGenerationProvider,
    render_lesson_markdown,
)
from .test_journey_workspace import active_journey


class LessonSchemaTests(TestCase):
    def valid_payload(self):
        return {
            "schema_version": "1.0",
            "introduction": "Start with the smallest useful version.",
            "sections": [
                {
                    "heading": "Set up the project",
                    "body": "Confirm what the project needs before changing it.",
                    "steps": ["Open the configuration.", "Write down the build command."],
                    "checkpoint": "Can you name the framework?",
                }
            ],
            "takeaways": ["Verify each small change."],
            "next_action": "Inspect the project configuration.",
        }

    def test_validates_and_renders_readable_markdown(self):
        draft = LessonDraft.model_validate(self.valid_payload())
        markdown = render_lesson_markdown(draft)
        self.assertIn("## Set up the project", markdown)
        self.assertIn("1. Open the configuration.", markdown)
        self.assertIn("**Checkpoint:**", markdown)
        self.assertIn("## Next action", markdown)

    def test_rejects_unknown_blank_oversized_and_url_content(self):
        cases = []
        unknown = self.valid_payload()
        unknown["unexpected"] = True
        cases.append(unknown)
        blank = self.valid_payload()
        blank["introduction"] = "   "
        cases.append(blank)
        oversized = self.valid_payload()
        oversized["sections"][0]["steps"] = ["step"] * 9
        cases.append(oversized)
        linked = self.valid_payload()
        linked["next_action"] = "Visit https://example.com"
        cases.append(linked)

        for payload in cases:
            with self.subTest(payload=payload):
                with self.assertRaises(ValidationError):
                    LessonDraft.model_validate(payload)

    def test_deterministic_provider_bounds_long_activity_instructions(self):
        context = {
            "activity": {
                "kind": "project",
                "objective": "Build a complete first version",
                "instructions": "Work through this carefully. " * 120,
                "expected_evidence": [
                    {"description": "A complete result " * 60}
                ],
            }
        }

        result = DeterministicLessonGenerationProvider().generate(
            activity_id="activity-long",
            context=context,
            request_id="request-long",
        )

        self.assertLessEqual(len(result.draft.next_action), 500)
        self.assertLessEqual(len(result.draft.sections[0].steps[0]), 2500)
        self.assertLessEqual(len(result.draft.sections[1].checkpoint), 500)


class LessonGenerationApiTests(APITestCase):
    def setUp(self):
        self.learner = User.objects.create_user(email="lesson@example.com")
        self.other = User.objects.create_user(email="other-lesson@example.com")
        self.goal, self.plan, self.version, self.activity, _ = active_journey(
            self.learner
        )
        self.url = (
            f"/api/v1/goals/{self.goal.id}/journey/activities/"
            f"{self.activity.id}/lesson/generate/"
        )

    def test_requires_authentication_and_hides_ownership(self):
        body = {"request_id": str(uuid.uuid4())}
        self.assertEqual(
            self.client.post(self.url, body, format="json").status_code,
            status.HTTP_401_UNAUTHORIZED,
        )
        self.client.force_authenticate(self.other)
        self.assertEqual(
            self.client.post(self.url, body, format="json").status_code,
            status.HTTP_404_NOT_FOUND,
        )

    def test_generates_persists_and_reuses_one_lesson(self):
        self.client.force_authenticate(self.learner)
        first_request = uuid.uuid4()
        generated = self.client.post(
            self.url, {"request_id": str(first_request)}, format="json"
        )

        self.assertEqual(generated.status_code, status.HTTP_201_CREATED)
        self.assertTrue(generated.data["activity"]["lesson"]["available"])
        self.assertIn("## Orient yourself", generated.data["activity"]["lesson"]["content"])
        self.activity.refresh_from_db()
        original_content = self.activity.lesson_content
        self.assertEqual(self.activity.lesson_generation_request_id, first_request)
        self.assertEqual(self.activity.lesson_schema_version, "1.0")
        self.assertEqual(self.activity.lesson_provider_metadata["provider"], "deterministic")
        self.assertIsNotNone(self.activity.lesson_generated_at)

        with patch(
            "learning.services.lesson_content.get_lesson_generation_provider"
        ) as provider_factory:
            reused = self.client.post(
                self.url, {"request_id": str(uuid.uuid4())}, format="json"
            )

        self.assertEqual(reused.status_code, status.HTTP_200_OK)
        provider_factory.assert_not_called()
        self.activity.refresh_from_db()
        self.assertEqual(self.activity.lesson_content, original_content)
        self.assertEqual(self.activity.lesson_generation_request_id, first_request)

    def test_strict_request_and_active_version_are_enforced(self):
        self.client.force_authenticate(self.learner)
        missing = self.client.post(self.url, {}, format="json")
        extra = self.client.post(
            self.url,
            {"request_id": str(uuid.uuid4()), "extra": True},
            format="json",
        )
        self.assertEqual(missing.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(extra.status_code, status.HTTP_400_BAD_REQUEST)

        self.plan.active_version = None
        self.plan.save(update_fields=("active_version", "updated_at"))
        not_ready = self.client.post(
            self.url, {"request_id": str(uuid.uuid4())}, format="json"
        )
        self.assertEqual(not_ready.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(not_ready.data["error"]["code"], "journey_not_ready")

    def test_activity_response_exposes_only_verified_resources(self):
        verified = Resource.objects.create(
            learner=self.learner,
            activity=self.activity,
            title="Django deployment guide",
            url="https://docs.example.com/deploy",
            source_name="Example Docs",
            description="A reviewed deployment walkthrough.",
            position=1,
            verification_status=Resource.VerificationStatus.VERIFIED,
            verified_at=timezone.now(),
        )
        for position, verification_status in enumerate(
            (
                Resource.VerificationStatus.PENDING,
                Resource.VerificationStatus.REJECTED,
                Resource.VerificationStatus.UNAVAILABLE,
            ),
            start=2,
        ):
            Resource.objects.create(
                learner=self.learner,
                activity=self.activity,
                title=f"Hidden {position}",
                url=f"https://example.com/{position}",
                source_name="Hidden",
                position=position,
                verification_status=verification_status,
            )
        self.client.force_authenticate(self.learner)

        detail = self.client.get(self.url.removesuffix("lesson/generate/"))

        self.assertEqual(detail.status_code, status.HTTP_200_OK)
        self.assertEqual(len(detail.data["activity"]["resources"]), 1)
        self.assertEqual(detail.data["activity"]["resources"][0]["id"], str(verified.id))
        self.assertEqual(Resource.objects.count(), 4)

    def test_provider_failure_leaves_activity_unchanged(self):
        provider = SimpleNamespace(
            generate=lambda **kwargs: (_ for _ in ()).throw(
                LessonProviderUnavailableError("upstream")
            )
        )
        with self.assertRaises(LessonProviderUnavailableError):
            generate_activity_lesson(
                goal=self.goal,
                activity_id=self.activity.id,
                request_id=uuid.uuid4(),
                provider=provider,
            )
        self.activity.refresh_from_db()
        self.assertEqual(self.activity.lesson_content, "")
        self.assertIsNone(self.activity.lesson_generation_request_id)
        self.assertEqual(Resource.objects.count(), 0)

    def test_persistence_failure_is_atomic(self):
        with patch.object(Activity, "save", side_effect=RuntimeError("database failure")):
            with self.assertRaises(RuntimeError):
                generate_activity_lesson(
                    goal=self.goal,
                    activity_id=self.activity.id,
                    request_id=uuid.uuid4(),
                )
        self.activity.refresh_from_db()
        self.assertEqual(self.activity.lesson_content, "")

    def test_provider_errors_use_stable_recoverable_api_codes(self):
        cases = (
            (
                LessonProviderConfigurationError("missing"),
                "lesson_generation_not_configured",
                status.HTTP_503_SERVICE_UNAVAILABLE,
            ),
            (
                LessonProviderRefusalError("refused"),
                "lesson_generation_refused",
                status.HTTP_422_UNPROCESSABLE_ENTITY,
            ),
            (
                LessonProviderIncompleteError("incomplete"),
                "lesson_generation_incomplete",
                status.HTTP_502_BAD_GATEWAY,
            ),
            (
                LessonProviderOutputError("invalid"),
                "invalid_lesson",
                status.HTTP_502_BAD_GATEWAY,
            ),
            (
                LessonProviderTimeoutError("late"),
                "lesson_generation_timeout",
                status.HTTP_504_GATEWAY_TIMEOUT,
            ),
            (
                LessonProviderRateLimitError("busy"),
                "lesson_provider_rate_limited",
                status.HTTP_503_SERVICE_UNAVAILABLE,
            ),
            (
                LessonProviderUnavailableError("down"),
                "lesson_generation_unavailable",
                status.HTTP_503_SERVICE_UNAVAILABLE,
            ),
        )
        self.client.force_authenticate(self.learner)
        for provider_error, code, expected_status in cases:
            with self.subTest(code=code):
                with patch(
                    "learning.services.lesson_content.get_lesson_generation_provider",
                    side_effect=provider_error,
                ):
                    response = self.client.post(
                        self.url,
                        {"request_id": str(uuid.uuid4())},
                        format="json",
                    )
                self.assertEqual(response.status_code, expected_status)
                self.assertEqual(response.data["error"]["code"], code)
        self.activity.refresh_from_db()
        self.assertEqual(self.activity.lesson_content, "")

    def test_lesson_generation_has_its_own_throttle(self):
        cache.clear()
        self.client.force_authenticate(self.learner)
        with patch.dict(
            ScopedRateThrottle.THROTTLE_RATES,
            {"lesson_generation": "1/hour"},
        ):
            first = self.client.post(
                self.url, {"request_id": str(uuid.uuid4())}, format="json"
            )
            second = self.client.post(
                self.url, {"request_id": str(uuid.uuid4())}, format="json"
            )
        self.assertEqual(first.status_code, status.HTTP_201_CREATED)
        self.assertEqual(second.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        cache.clear()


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
    LESSON_MODEL="gpt-6-sol",
    LESSON_REASONING_EFFORT="medium",
    LESSON_MAX_OUTPUT_TOKENS=6000,
)
class OpenAILessonProviderTests(TestCase):
    def setUp(self):
        learner = User.objects.create_user(email="provider-lesson@example.com")
        goal, plan, _, activity, _ = active_journey(learner)
        self.activity = activity
        self.context = lesson_generation_context(goal, plan, activity)
        self.draft = DeterministicLessonGenerationProvider().generate(
            activity_id=str(activity.id),
            context=self.context,
            request_id=str(uuid.uuid4()),
        ).draft

    def provider(self, results):
        responses = FakeResponses(results)
        return OpenAILessonGenerationProvider(
            client=SimpleNamespace(responses=responses)
        ), responses

    def response(self, *, parsed=None, status="completed", output=None, request_id="req_1"):
        return SimpleNamespace(
            status=status,
            output_parsed=parsed,
            output=output or [],
            _request_id=request_id,
        )

    def generate(self, provider):
        return provider.generate(
            activity_id=str(self.activity.id),
            context=self.context,
            request_id=str(uuid.uuid4()),
        )

    def test_uses_structured_outputs_without_storage(self):
        provider, responses = self.provider([self.response(parsed=self.draft)])
        with self.assertLogs("learning.services.lesson_generation", level="INFO") as logs:
            result = self.generate(provider)

        self.assertEqual(result.draft.schema_version, "1.0")
        call = responses.calls[0]
        self.assertEqual(call["model"], "gpt-6-sol")
        self.assertEqual(call["reasoning"], {"effort": "medium"})
        self.assertEqual(call["text_format"], LessonDraft)
        self.assertFalse(call["store"])
        self.assertNotIn("provider-lesson@example.com", call["input"][1]["content"])
        self.assertNotIn(self.activity.objective, " ".join(logs.output))

    @override_settings(OPENAI_API_KEY="")
    def test_missing_openai_configuration_fails_without_fallback(self):
        with self.assertRaises(LessonProviderConfigurationError):
            OpenAILessonGenerationProvider()

    def test_invalid_output_is_retried_once(self):
        invalid = self.response(parsed={"schema_version": "1.0"}, request_id="bad")
        provider, responses = self.provider(
            [invalid, self.response(parsed=self.draft, request_id="good")]
        )
        self.generate(provider)
        self.assertEqual(len(responses.calls), 2)

    def test_pilot_limit_prevents_provider_call(self):
        provider, responses = self.provider([])
        with patch(
            "learning.services.lesson_generation.reserve_pilot_ai_call",
            side_effect=PilotLimitReached(),
        ):
            with self.assertRaises(PilotLimitReached):
                self.generate(provider)
        self.assertEqual(responses.calls, [])

    def test_pilot_reserves_again_before_retry(self):
        invalid = self.response(parsed={"schema_version": "1.0"})
        provider, responses = self.provider([invalid])
        with patch(
            "learning.services.lesson_generation.reserve_pilot_ai_call",
            side_effect=[None, PilotLimitReached()],
        ) as reserve:
            with self.assertRaises(PilotLimitReached):
                self.generate(provider)
        self.assertEqual(reserve.call_count, 2)
        self.assertEqual(len(responses.calls), 1)

    def test_repeated_invalid_output_fails_after_one_retry(self):
        invalid = self.response(parsed={"schema_version": "1.0"})
        provider, responses = self.provider([invalid, invalid])
        with self.assertRaises(LessonProviderOutputError):
            self.generate(provider)
        self.assertEqual(len(responses.calls), 2)

    def test_terminal_provider_failures_are_not_retried(self):
        refusal = self.response(
            parsed=None,
            output=[SimpleNamespace(content=[SimpleNamespace(refusal="No")])],
        )
        incomplete = self.response(parsed=None, status="incomplete")
        cases = (
            (refusal, LessonProviderRefusalError),
            (incomplete, LessonProviderIncompleteError),
            (APITimeoutError("late"), LessonProviderTimeoutError),
            (RateLimitError("busy"), LessonProviderRateLimitError),
            (RuntimeError("down"), LessonProviderUnavailableError),
        )
        for raw, expected in cases:
            with self.subTest(expected=expected):
                provider, responses = self.provider([raw])
                with self.assertRaises(expected):
                    self.generate(provider)
                self.assertEqual(len(responses.calls), 1)
