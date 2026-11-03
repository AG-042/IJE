import json
import logging
import re
from datetime import date
from time import perf_counter
from typing import Literal, Protocol

from django.conf import settings
from pydantic import BaseModel, ConfigDict, Field, model_validator


logger = logging.getLogger(__name__)

QuestionKey = Literal[
    "starting_point",
    "time_available",
    "preferred_approach",
    "constraints",
    "deadline",
]

QUESTION_KEYS = {
    "starting_point",
    "time_available",
    "preferred_approach",
    "constraints",
    "deadline",
}


class ProviderConfigurationError(Exception):
    pass


class ProviderUnavailableError(Exception):
    pass


class ProviderRefusalError(Exception):
    pass


class ProviderOutputError(Exception):
    pass


class QuestionOption(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    value: str = Field(min_length=1, max_length=100)
    label: str = Field(min_length=1, max_length=120)


class FollowUpQuestion(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    key: QuestionKey
    prompt: str = Field(min_length=1, max_length=300)
    hint: str = Field(min_length=1, max_length=300)
    options: list[QuestionOption] = Field(max_length=6)


class GoalInterpretation(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    desired_outcome: str = Field(min_length=1, max_length=600)
    skill_area: str = Field(min_length=1, max_length=150)
    starting_point: str | None = Field(default=None, max_length=1000)
    time_available: str | None = Field(default=None, max_length=500)
    preferred_approach: str | None = Field(default=None, max_length=500)
    constraints: list[str] = Field(max_length=10)
    deadline: date | None = None


class InterpretationResult(BaseModel):
    model_config = ConfigDict(extra="forbid")

    type: Literal["question", "complete"]
    interpretation: GoalInterpretation
    missing_fields: list[QuestionKey]
    applicable_response_keys: list[QuestionKey]
    question: FollowUpQuestion | None

    @model_validator(mode="after")
    def validate_question_state(self):
        if self.type == "question" and self.question is None:
            raise ValueError("Question results require a question.")
        if self.type == "complete" and self.question is not None:
            raise ValueError("Complete results cannot include a question.")
        if self.question and self.question.key not in self.missing_fields:
            raise ValueError("The follow-up key must be listed as missing.")
        return self


class GoalInterpretationProvider(Protocol):
    def interpret(self, *, goal: str, responses: list[dict], current_step: int) -> InterpretationResult:
        ...


QUESTIONS = {
    "starting_point": FollowUpQuestion(
        key="starting_point",
        prompt="Where are you starting from?",
        hint="No judgment here — this helps us choose a useful first step.",
        options=[
            QuestionOption(value="brand_new", label="Brand new"),
            QuestionOption(value="tried_basics", label="I’ve tried the basics"),
            QuestionOption(value="some_experience", label="I have some experience"),
            QuestionOption(value="leveling_up", label="I’m ready to level up"),
        ],
    ),
    "time_available": FollowUpQuestion(
        key="time_available",
        prompt="What kind of rhythm fits your life?",
        hint="Choose a starting pace, or describe your schedule in your own words.",
        options=[
            QuestionOption(value="daily_moments", label="15–20 min a day"),
            QuestionOption(value="few_sessions", label="A few sessions a week"),
            QuestionOption(value="weekend_focus", label="Weekend deep dives"),
            QuestionOption(value="flexible", label="Keep it flexible"),
        ],
    ),
    "preferred_approach": FollowUpQuestion(
        key="preferred_approach",
        prompt="How would you most enjoy learning this?",
        hint="Pick what sounds motivating — we can mix approaches later.",
        options=[
            QuestionOption(value="projects", label="Build small projects"),
            QuestionOption(value="guided", label="Follow guided lessons"),
            QuestionOption(value="practice", label="Learn through practice"),
            QuestionOption(value="mixed", label="A thoughtful mix"),
        ],
    ),
    "constraints": FollowUpQuestion(
        key="constraints",
        prompt="Is there anything your plan should work around?",
        hint="Tools, accessibility needs, budget, or other limits all count.",
        options=[
            QuestionOption(value="no_constraints", label="Nothing specific"),
            QuestionOption(value="free_tools", label="Use free tools only"),
            QuestionOption(value="limited_budget", label="Keep costs low"),
            QuestionOption(value="accessibility", label="I have accessibility needs"),
        ],
    ),
    "deadline": FollowUpQuestion(
        key="deadline",
        prompt="Are you working toward a particular date?",
        hint="A rough deadline is useful, or say there isn’t one.",
        options=[
            QuestionOption(value="no_deadline", label="No fixed deadline"),
            QuestionOption(value="one_month", label="Within a month"),
            QuestionOption(value="three_months", label="Within three months"),
            QuestionOption(value="six_months", label="Within six months"),
        ],
    ),
}


def _response_map(responses):
    return {response["question_key"]: response["answer"] for response in responses}


def _skill_area(goal):
    lowered = goal.lower()
    areas = {
        "Illustration": ("illustrat", "draw", "picture book"),
        "Software development": ("code", "python", "javascript", "app", "software"),
        "Data analysis": ("data", "spreadsheet", "analysis", "report"),
        "Design": ("design", "figma", "ui", "ux"),
        "Writing": ("write", "writing", "novel", "story"),
    }
    for label, keywords in areas.items():
        if any(keyword in lowered for keyword in keywords):
            return label
    return "General learning"


class DeterministicGoalInterpretationProvider:
    """Predictable local scaffold; it is intentionally not presented as AI."""

    def interpret(self, *, goal, responses, current_step):
        answers = _response_map(responses)
        lowered = goal.lower()
        starting_point = answers.get("starting_point")
        if not starting_point and any(
            phrase in lowered
            for phrase in ("beginner", "brand new", "new to", "already know", "experience")
        ):
            starting_point = "Described in the learning goal"

        time_available = answers.get("time_available")
        if not time_available and re.search(
            r"\b(?:(?:\d+|one|two|three|four|five)\s*(?:minutes?|mins?|hours?)|daily|weekly|weekends?)\b",
            lowered,
        ):
            time_available = "Described in the learning goal"

        preferred_approach = answers.get("preferred_approach")
        if not preferred_approach and any(
            word in lowered
            for word in ("project", "hands-on", "practice", "course", "lesson", "video")
        ):
            preferred_approach = "Described in the learning goal"

        constraints = [answers["constraints"]] if answers.get("constraints") else []
        deadline = None
        if answers.get("deadline") and answers["deadline"] != "No fixed deadline":
            try:
                deadline = date.fromisoformat(answers["deadline"])
            except ValueError:
                constraints.append(f"Deadline: {answers['deadline']}")

        interpretation = GoalInterpretation(
            desired_outcome=goal,
            skill_area=_skill_area(goal),
            starting_point=starting_point,
            time_available=time_available,
            preferred_approach=preferred_approach,
            constraints=constraints,
            deadline=deadline,
        )
        missing = [
            key
            for key, value in (
                ("starting_point", starting_point),
                ("time_available", time_available),
                ("preferred_approach", preferred_approach),
            )
            if not value
        ]
        applicable = [
            response["question_key"]
            for response in responses
            if response["question_key"] in QUESTION_KEYS
        ]
        next_key = missing[0] if missing and current_step < 3 else None
        return InterpretationResult(
            type="question" if next_key else "complete",
            interpretation=interpretation,
            missing_fields=missing,
            applicable_response_keys=applicable,
            question=QUESTIONS[next_key] if next_key else None,
        )


SYSTEM_INSTRUCTIONS = """You interpret a self-directed learner's goal.
Extract only details supported by the learner's goal and prior answers. Never invent experience,
time, preferences, constraints, or dates. Unknown optional fields must be null or empty. Preserve
the learner's intended outcome in clear, concise language. Ask at most one useful follow-up from
the allowed keys. Prefer starting_point, time_available, then preferred_approach; ask about a
constraint or deadline only when the learner indicates one may matter. If current_step is 3,
return complete with no question. applicable_response_keys may contain only supplied response
keys that still apply to the current goal. Never ask a question that has already been answered.
Every question must include two to four concise, distinct quick-select options that directly
answer its prompt; never return an empty options array. The interface separately allows a custom
answer, so options should cover common cases without claiming to be exhaustive. Return only the
supplied structured schema."""


def _response_refusal(response):
    direct_refusal = getattr(response, "refusal", None)
    if direct_refusal:
        return direct_refusal
    for output_item in getattr(response, "output", []) or []:
        for content_item in getattr(output_item, "content", []) or []:
            refusal = getattr(content_item, "refusal", None)
            if refusal:
                return refusal
    return None


def _error_category(error):
    error_name = type(error).__name__
    if error_name in {"TimeoutError", "APITimeoutError"}:
        return "timeout"
    if error_name == "RateLimitError":
        return "rate_limit"
    return "upstream_failure"


def _validation_issue_summary(error):
    if not hasattr(error, "errors"):
        return "unknown"
    issues = error.errors(include_url=False, include_context=False, include_input=False)
    return ",".join(
        f"{'.'.join(str(part) for part in issue.get('loc', ()))}:{issue.get('type', 'invalid')}"
        for issue in issues[:6]
    ) or "unknown"


class OpenAIGoalInterpretationProvider:
    def __init__(self, client=None):
        if not settings.OPENAI_API_KEY and client is None:
            raise ProviderConfigurationError("OpenAI is not configured.")
        if client is None:
            from openai import OpenAI

            client = OpenAI(
                api_key=settings.OPENAI_API_KEY,
                timeout=settings.OPENAI_TIMEOUT_SECONDS,
            )
        self.client = client

    def interpret(self, *, goal, responses, current_step):
        payload = {
            "goal": goal,
            "responses": responses,
            "current_step": current_step,
            "allowed_question_keys": sorted(QUESTION_KEYS),
        }
        started = perf_counter()
        request_id = None
        for attempt in range(2):
            try:
                response = self.client.responses.parse(
                    model=settings.OPENAI_MODEL,
                    reasoning={"effort": settings.OPENAI_REASONING_EFFORT},
                    input=[
                        {"role": "system", "content": SYSTEM_INSTRUCTIONS},
                        {"role": "user", "content": json.dumps(payload)},
                    ],
                    text_format=InterpretationResult,
                )
                request_id = getattr(response, "_request_id", None)
                parsed = response.output_parsed
                if parsed is None:
                    refusal = _response_refusal(response)
                    if refusal:
                        logger.warning(
                            "goal_interpretation provider=openai model=%s duration_ms=%d request_id=%s error_category=refusal",
                            settings.OPENAI_MODEL,
                            (perf_counter() - started) * 1000,
                            request_id,
                        )
                        raise ProviderRefusalError("The model declined this request.")
                    raise ProviderOutputError("No parsed interpretation was returned.")
                result = InterpretationResult.model_validate(parsed)
                if current_step >= 3 and result.type != "complete":
                    raise ProviderOutputError("The provider exceeded the follow-up limit.")
                if result.question and len(result.question.options) < 2:
                    if attempt == 0:
                        raise ProviderOutputError(
                            "The provider omitted quick-select options."
                        )
                    logger.warning(
                        "goal_interpretation provider=openai model=%s duration_ms=%d request_id=%s error_category=missing_options_fallback",
                        settings.OPENAI_MODEL,
                        (perf_counter() - started) * 1000,
                        request_id,
                    )
                    result = result.model_copy(
                        update={
                            "question": result.question.model_copy(
                                update={
                                    "options": QUESTIONS[result.question.key].options
                                }
                            )
                        }
                    )
                response_keys = {item["question_key"] for item in responses}
                if not set(result.applicable_response_keys).issubset(response_keys):
                    result = result.model_copy(
                        update={
                            "applicable_response_keys": [
                                key
                                for key in result.applicable_response_keys
                                if key in response_keys
                            ]
                        }
                    )
                if result.question and result.question.key in response_keys:
                    raise ProviderOutputError("The provider repeated an answered question.")
                logger.info(
                    "goal_interpretation provider=openai model=%s duration_ms=%d request_id=%s",
                    settings.OPENAI_MODEL,
                    (perf_counter() - started) * 1000,
                    request_id,
                )
                return result
            except ProviderRefusalError:
                raise
            except ProviderOutputError:
                if attempt == 0:
                    continue
                logger.warning(
                    "goal_interpretation provider=openai model=%s duration_ms=%d request_id=%s error_category=invalid_output",
                    settings.OPENAI_MODEL,
                    (perf_counter() - started) * 1000,
                    request_id,
                )
                raise
            except Exception as error:
                error_name = type(error).__name__
                if error_name in {"ValidationError", "LengthFinishReasonError"}:
                    if attempt == 0:
                        continue
                    logger.warning(
                        "goal_interpretation provider=openai model=%s duration_ms=%d request_id=%s error_category=invalid_output validation_issues=%s",
                        settings.OPENAI_MODEL,
                        (perf_counter() - started) * 1000,
                        request_id or getattr(error, "request_id", None),
                        _validation_issue_summary(error),
                    )
                    raise ProviderOutputError("The provider returned invalid output.") from error
                logger.warning(
                    "goal_interpretation provider=openai model=%s duration_ms=%d request_id=%s error_category=%s",
                    settings.OPENAI_MODEL,
                    (perf_counter() - started) * 1000,
                    getattr(error, "request_id", None),
                    _error_category(error),
                )
                raise ProviderUnavailableError("The interpretation provider is unavailable.") from error
        raise ProviderOutputError("The provider returned invalid output.")


def get_goal_interpretation_provider():
    provider_name = settings.GOAL_INTERPRETATION_PROVIDER
    if provider_name == "deterministic":
        return DeterministicGoalInterpretationProvider()
    if provider_name == "openai":
        return OpenAIGoalInterpretationProvider()
    raise ProviderConfigurationError(f"Unknown goal interpretation provider: {provider_name}")
