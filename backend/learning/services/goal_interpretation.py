import json
import logging
import re
from datetime import date
from time import perf_counter
from typing import Literal, Protocol

from django.conf import settings
from accounts.pilot import reserve_pilot_ai_call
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


SYSTEM_INSTRUCTIONS = """Understand what the learner actually wants to achieve and clarify the
few choices that would materially change their route. Return only the supplied structured schema.

Extract only details supported by the goal and prior answers. Never invent experience, tools,
medium, deliverable format, time, preferences, constraints, or dates. Unknown optional fields must
be null or empty. Preserve the learner's intended outcome, including confirmed format and scope,
in desired_outcome. Preserve their intent to finish a concrete task versus learn a broader skill;
do not rewrite 'host my existing website' as 'learn web development'. Having an AI-built artifact
does not establish competence with the tools used to make or deploy it.

Conversation style
- Sound like a thoughtful companion discussing this particular spark, not an intake form. Ground
  the question, hint, and every choice in the learner's intended result and previous answers.
- Avoid generic questions such as 'Where are you starting from?' or 'How do you like to learn?'
  when a concrete version would help: 'What do you have ready to put online?' or 'How do you want
  people to read your picture book?' Use the learner's words without repeating the full goal.
- Use the hint to briefly connect the answer to a real decision: 'This helps us choose a hosting
  route that can run your site', rather than generic reassurance. Acknowledge a prior answer only
  when it makes the next question clearer; avoid repetitive praise, filler, and assumed expertise.
- Options must describe meaningful situations for this goal, not a reused beginner/intermediate/
  advanced or daily/weekly/weekend list. If experience matters, describe concrete relevant tasks
  they may have tried. Keep technical distinctions understandable and offer an unsure path.

Question selection
- Ask one focused question at a time and at most three in total. Prioritize the unanswered choice
  with the biggest effect on the result, tools, or prerequisites, not a fixed questionnaire.
- Clarify ambiguous deliverable format or scope BEFORE generic experience, schedule, or learning
  preference questions when the answer changes the route. For 'make a picture book', ask whether
  the desired result is digital, printed, both, or undecided; do not infer the delivery format
  from the drawing medium. A digital drawing can still be used in a printed book.
- For 'host the website I vibe coded', first clarify what already exists and its deployment needs
  if unknown; offer an 'I'm not sure' choice and use plain language. Do not require the learner
  to know technical framework names. Ask about tools or budget only where the choice matters.
- Use the existing stable keys: constraints for output-format/scope/compatibility requirements,
  starting_point for experience or the current state of an existing project, preferred_approach
  for guided task completion versus broader learning, and time_available or deadline for timing.
  Read each prior question together with its answer, not just its key. Carry confirmed format
  into desired_outcome and constraints, rather than mislabelling it as a learning preference.
- Never repeat an answered question or reuse an answered question key. Use the remaining budget
  for necessary prerequisites, not to fill every field. Complete early when sufficient; simple
  tasks do not require a question about weekly study habits. Respect explicitly stated learning
  intent even when the end artifact seems small.
- If a learner is unsure, preserve that uncertainty explicitly as a requirement to resolve the
  choice before dependent work. At current_step 3 return complete with no question; unresolved
  outcome choices must remain explicit in constraints, never silently default to a format.

applicable_response_keys may contain only supplied response keys that still apply to the current
goal. Every question must include two to four concise, distinct quick-select options that answer
that specific prompt; never return an empty options array. Include 'Not sure yet' when appropriate.
The interface separately allows a custom answer. Options are suggestions, not assumed facts.
"""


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
                max_retries=0 if settings.PILOT_ACCESS_REQUIRED else 2,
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
            reserve_pilot_ai_call()
            try:
                response = self.client.responses.parse(
                    model=settings.OPENAI_MODEL,
                    reasoning={"effort": settings.OPENAI_REASONING_EFFORT},
                    input=[
                        {"role": "system", "content": SYSTEM_INSTRUCTIONS},
                        {"role": "user", "content": json.dumps(payload)},
                    ],
                    **({"max_output_tokens": 1800, "store": False} if settings.PILOT_ACCESS_REQUIRED else {}),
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
                    raise ProviderOutputError(
                        "The provider omitted quick-select options."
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
