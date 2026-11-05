from types import SimpleNamespace
from unittest.mock import Mock, patch

from django.core.cache import cache
from django.test import SimpleTestCase, override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from .models import Goal, OnboardingResponse
from .services.goal_interpretation import (
    DeterministicGoalInterpretationProvider,
    OpenAIGoalInterpretationProvider,
    ProviderConfigurationError,
    ProviderOutputError,
    ProviderRefusalError,
    ProviderUnavailableError,
)


DETAILED_GOAL = (
    "I am a beginner who wants to learn Python through hands-on projects "
    "for two hours every week"
)


def valid_interpretation(**overrides):
    result = {
        "type": "complete",
        "interpretation": {
            "desired_outcome": "Automate a weekly report with Python",
            "skill_area": "Software development",
            "starting_point": "Beginner",
            "time_available": "Two hours weekly",
            "preferred_approach": "Hands-on projects",
            "constraints": [],
            "deadline": None,
        },
        "missing_fields": [],
        "applicable_response_keys": [],
        "question": None,
    }
    result.update(overrides)
    return result


def question_interpretation(options):
    return valid_interpretation(
        type="question",
        missing_fields=["starting_point"],
        question={
            "key": "starting_point",
            "prompt": "What experience do you already have?",
            "hint": "Choose the closest fit.",
            "options": options,
        },
    )


class FakeResponses:
    def __init__(self, outcomes):
        self.outcomes = list(outcomes)
        self.calls = []

    def parse(self, **kwargs):
        self.calls.append(kwargs)
        outcome = self.outcomes.pop(0)
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


class GoalInterpretationProviderTests(SimpleTestCase):
    def test_detailed_goal_can_complete_without_follow_ups(self):
        result = DeterministicGoalInterpretationProvider().interpret(
            goal=DETAILED_GOAL,
            responses=[],
            current_step=0,
        )

        self.assertEqual(result.type, "complete")
        self.assertIsNone(result.question)
        self.assertEqual(result.missing_fields, [])

    def test_demo_provider_asks_adaptive_questions_and_stops_at_three(self):
        provider = DeterministicGoalInterpretationProvider()
        first = provider.interpret(
            goal="I want to learn pottery well enough to make a useful mug",
            responses=[],
            current_step=0,
        )
        self.assertEqual(first.question.key, "starting_point")

        responses = [
            {
                "question_key": "starting_point",
                "question": first.question.prompt,
                "answer": "Brand new",
                "choice": "brand_new",
            }
        ]
        second = provider.interpret(
            goal="I want to learn pottery well enough to make a useful mug",
            responses=responses,
            current_step=1,
        )
        self.assertEqual(second.question.key, "time_available")
        self.assertEqual(second.applicable_response_keys, ["starting_point"])

        responses.extend(
            [
                {
                    "question_key": "time_available",
                    "question": second.question.prompt,
                    "answer": "Weekend deep dives",
                    "choice": "weekend_focus",
                },
                {
                    "question_key": "preferred_approach",
                    "question": "How would you most enjoy learning this?",
                    "answer": "Build small projects",
                    "choice": "projects",
                },
            ]
        )
        complete = provider.interpret(
            goal="I want to learn pottery well enough to make a useful mug",
            responses=responses,
            current_step=3,
        )
        self.assertEqual(complete.type, "complete")
        self.assertIsNone(complete.question)

    @override_settings(
        OPENAI_API_KEY="test-key",
        OPENAI_MODEL="gpt-6-luna",
        OPENAI_REASONING_EFFORT="low",
    )
    def test_openai_provider_returns_valid_structured_output(self):
        responses = FakeResponses(
            [SimpleNamespace(output_parsed=valid_interpretation(), _request_id="req_123")]
        )
        provider = OpenAIGoalInterpretationProvider(
            client=SimpleNamespace(responses=responses)
        )

        result = provider.interpret(goal=DETAILED_GOAL, responses=[], current_step=0)

        self.assertEqual(result.type, "complete")
        self.assertEqual(len(responses.calls), 1)
        self.assertEqual(responses.calls[0]["model"], "gpt-6-luna")
        self.assertEqual(responses.calls[0]["reasoning"], {"effort": "low"})

    @override_settings(OPENAI_API_KEY="test-key")
    def test_malformed_output_is_retried_once(self):
        responses = FakeResponses(
            [
                SimpleNamespace(output_parsed=None, refusal=None),
                SimpleNamespace(output_parsed=valid_interpretation(), _request_id="req_456"),
            ]
        )
        provider = OpenAIGoalInterpretationProvider(
            client=SimpleNamespace(responses=responses)
        )

        result = provider.interpret(goal=DETAILED_GOAL, responses=[], current_step=0)

        self.assertEqual(result.type, "complete")
        self.assertEqual(len(responses.calls), 2)

    @override_settings(OPENAI_API_KEY="test-key")
    def test_repeated_malformed_output_is_rejected(self):
        responses = FakeResponses(
            [
                SimpleNamespace(output_parsed=None, refusal=None),
                SimpleNamespace(output_parsed=None, refusal=None),
            ]
        )
        provider = OpenAIGoalInterpretationProvider(
            client=SimpleNamespace(responses=responses)
        )

        with self.assertRaises(ProviderOutputError):
            provider.interpret(goal=DETAILED_GOAL, responses=[], current_step=0)

        self.assertEqual(len(responses.calls), 2)

    @override_settings(OPENAI_API_KEY="test-key")
    def test_empty_quick_options_are_retried_as_incomplete_output(self):
        responses = FakeResponses(
            [
                SimpleNamespace(output_parsed=question_interpretation([])),
                SimpleNamespace(
                    output_parsed=question_interpretation(
                        [
                            {"value": "beginner", "label": "Complete beginner"},
                            {"value": "some_experience", "label": "Some experience"},
                        ]
                    ),
                    _request_id="req_options",
                ),
            ]
        )
        provider = OpenAIGoalInterpretationProvider(
            client=SimpleNamespace(responses=responses)
        )

        result = provider.interpret(
            goal="I want to learn how to grow herbs in my outdoor space",
            responses=[],
            current_step=0,
        )

        self.assertEqual(len(responses.calls), 2)
        self.assertEqual(len(result.question.options), 2)

    @override_settings(OPENAI_API_KEY="test-key")
    def test_missing_format_choices_fail_instead_of_using_unrelated_generic_choices(self):
        question = valid_interpretation(
            type="question",
            missing_fields=["constraints"],
            question={
                "key": "constraints",
                "prompt": "Should your picture book be digital or printed?",
                "hint": "Choose the format you want readers to use.",
                "options": [],
            },
        )
        responses = FakeResponses(
            [
                SimpleNamespace(output_parsed=question),
                SimpleNamespace(
                    output_parsed=question,
                    _request_id="req_options_missing",
                ),
            ]
        )
        provider = OpenAIGoalInterpretationProvider(
            client=SimpleNamespace(responses=responses)
        )

        with self.assertLogs(
            "learning.services.goal_interpretation", level="WARNING"
        ) as logs:
            with self.assertRaises(ProviderOutputError):
                provider.interpret(
                    goal="I want to create my first picture book",
                    responses=[],
                    current_step=0,
                )

        self.assertEqual(len(responses.calls), 2)
        self.assertIn("error_category=invalid_output", logs.output[0])

    @override_settings(OPENAI_API_KEY="test-key")
    def test_refusal_is_not_retried(self):
        refusal_responses = FakeResponses(
            [SimpleNamespace(output_parsed=None, refusal="Cannot help")]
        )
        refusal_provider = OpenAIGoalInterpretationProvider(
            client=SimpleNamespace(responses=refusal_responses)
        )
        with self.assertRaises(ProviderRefusalError):
            refusal_provider.interpret(goal=DETAILED_GOAL, responses=[], current_step=0)
        self.assertEqual(len(refusal_responses.calls), 1)

    @override_settings(OPENAI_API_KEY="test-key")
    def test_timeout_rate_limit_and_upstream_failures_are_not_retried(self):
        RateLimitError = type("RateLimitError", (Exception,), {})
        APIConnectionError = type("APIConnectionError", (Exception,), {})
        cases = [
            (TimeoutError("timed out"), "timeout"),
            (RateLimitError("slow down"), "rate_limit"),
            (APIConnectionError("offline"), "upstream_failure"),
        ]

        for error, category in cases:
            with self.subTest(category=category):
                failed_responses = FakeResponses([error])
                failed_provider = OpenAIGoalInterpretationProvider(
                    client=SimpleNamespace(responses=failed_responses)
                )
                with self.assertLogs(
                    "learning.services.goal_interpretation", level="WARNING"
                ) as logs:
                    with self.assertRaises(ProviderUnavailableError):
                        failed_provider.interpret(
                            goal=DETAILED_GOAL,
                            responses=[],
                            current_step=0,
                        )
                self.assertEqual(len(failed_responses.calls), 1)
                self.assertIn(f"error_category={category}", logs.output[0])
                self.assertNotIn(DETAILED_GOAL, logs.output[0])

    @override_settings(OPENAI_API_KEY="")
    def test_openai_provider_requires_a_server_side_key(self):
        with self.assertRaises(ProviderConfigurationError):
            OpenAIGoalInterpretationProvider()


@override_settings(GOAL_INTERPRETATION_PROVIDER="deterministic")
class GoalInterpretationApiTests(APITestCase):
    endpoint = "/api/v1/onboarding/interpret/"

    def setUp(self):
        cache.clear()

    def payload(self, **overrides):
        data = {"goal": DETAILED_GOAL, "responses": [], "current_step": 0}
        data.update(overrides)
        return data

    def test_endpoint_is_public_stateless_and_returns_the_contract(self):
        response = self.client.post(self.endpoint, self.payload(), format="json")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["type"], "complete")
        self.assertEqual(
            set(response.data),
            {
                "type",
                "interpretation",
                "missing_fields",
                "applicable_response_keys",
                "question",
            },
        )
        self.assertEqual(Goal.objects.count(), 0)
        self.assertEqual(OnboardingResponse.objects.count(), 0)

    def test_request_validation_rejects_invalid_and_unknown_content(self):
        cases = [
            self.payload(goal="too short"),
            self.payload(current_step=0, responses=[{
                "question_key": "starting_point",
                "question": "Where are you starting?",
                "answer": "Brand new",
            }]),
            self.payload(extra="not allowed"),
            self.payload(current_step=1, responses=[{
                "question_key": "invented_key",
                "question": "Invented?",
                "answer": "No",
            }]),
            self.payload(current_step=1, responses=[{
                "question_key": "starting_point",
                "question": "Where are you starting?",
                "answer": "x" * 1001,
            }]),
            self.payload(current_step=3, responses=[
                {"question_key": "starting_point", "question": "Q1", "answer": "A1"},
                {"question_key": "time_available", "question": "Q2", "answer": "A2"},
                {"question_key": "preferred_approach", "question": "Q3", "answer": "A3"},
                {"question_key": "deadline", "question": "Q4", "answer": "A4"},
            ]),
        ]

        for payload in cases:
            with self.subTest(payload=payload):
                response = self.client.post(self.endpoint, payload, format="json")
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(response.data["error"]["code"], "validation_error")

    @patch("learning.views.get_goal_interpretation_provider")
    def test_provider_errors_use_stable_error_envelopes(self, provider_factory):
        cases = [
            (
                ProviderConfigurationError("missing key"),
                status.HTTP_503_SERVICE_UNAVAILABLE,
                "goal_interpretation_not_configured",
            ),
            (
                ProviderRefusalError("refused"),
                status.HTTP_422_UNPROCESSABLE_ENTITY,
                "goal_not_interpretable",
            ),
            (
                ProviderOutputError("invalid"),
                status.HTTP_503_SERVICE_UNAVAILABLE,
                "invalid_ai_output",
            ),
            (
                ProviderUnavailableError("offline"),
                status.HTTP_503_SERVICE_UNAVAILABLE,
                "goal_interpretation_unavailable",
            ),
        ]

        for error, expected_status, expected_code in cases:
            with self.subTest(code=expected_code):
                provider = Mock()
                provider.interpret.side_effect = error
                provider_factory.return_value = provider
                response = self.client.post(self.endpoint, self.payload(), format="json")
                self.assertEqual(response.status_code, expected_status)
                self.assertEqual(response.data["error"]["code"], expected_code)

    def test_endpoint_is_throttled(self):
        for _ in range(30):
            response = self.client.post(self.endpoint, self.payload(), format="json")
            self.assertEqual(response.status_code, status.HTTP_200_OK)

        response = self.client.post(self.endpoint, self.payload(), format="json")

        self.assertEqual(response.status_code, status.HTTP_429_TOO_MANY_REQUESTS)
        self.assertEqual(response.data["error"]["code"], "throttled")
