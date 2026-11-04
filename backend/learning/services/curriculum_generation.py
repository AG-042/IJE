"""Curriculum generation providers for Task 8.

Providers return the Task 7 schema and never persist data themselves. This keeps
OpenAI calls replaceable and makes persistence atomic and independently testable.
"""

import json
import logging
from dataclasses import dataclass
from time import perf_counter
from typing import Protocol

from django.conf import settings
from pydantic import ValidationError

from .curriculum_schema import (
    CurriculumPlanDraft,
    CurriculumValidationError,
    validate_curriculum_payload,
)


logger = logging.getLogger(__name__)


class CurriculumProviderConfigurationError(Exception):
    pass


class CurriculumProviderRefusalError(Exception):
    pass


class CurriculumProviderIncompleteError(Exception):
    pass


class CurriculumProviderOutputError(Exception):
    pass


class CurriculumProviderTimeoutError(Exception):
    pass


class CurriculumProviderRateLimitError(Exception):
    pass


class CurriculumProviderQuotaError(Exception):
    pass


class CurriculumProviderUnavailableError(Exception):
    pass


@dataclass(frozen=True)
class GeneratedCurriculum:
    draft: CurriculumPlanDraft
    provider_metadata: dict


class CurriculumGenerationProvider(Protocol):
    def generate(
        self,
        *,
        goal_id: str,
        goal_snapshot: dict,
        base_version: dict | None,
        change_request: str,
    ) -> GeneratedCurriculum:
        ...


def _short_title(skill_area, desired_outcome):
    skill = (skill_area or "Your skill").strip()
    outcome = (desired_outcome or "Build practical confidence").strip()
    title = f"{skill}: a practical learning route"
    return title[:200] if len(title) <= 200 else outcome[:200]


class DeterministicCurriculumGenerationProvider:
    """A predictable local demo provider; it is never represented as AI."""

    def generate(
        self,
        *,
        goal_id,
        goal_snapshot,
        base_version,
        change_request,
    ):
        desired_outcome = goal_snapshot["desired_outcome"]
        skill_area = goal_snapshot["skill_area"]
        pace = goal_snapshot.get("time_available") or "a sustainable weekly rhythm"
        approach = goal_snapshot.get("preferred_approach") or "a mix of guidance and practice"
        adjustment = (
            f" The learner asked for this adjustment: {change_request}."
            if change_request
            else ""
        )
        payload = {
            "schema_version": "1.0",
            "title": _short_title(skill_area, desired_outcome),
            "summary": (
                f"A focused route toward {desired_outcome}, paced around {pace} and shaped as {approach}."
                f"{adjustment}"
            )[:2000],
            "estimated_duration_weeks": 4,
            "learning_outcomes": [
                f"Explain the essential ideas behind {skill_area}.",
                f"Apply {skill_area} in a small, useful piece of work.",
                "Evaluate the work against clear evidence and choose a next step.",
            ],
            "milestones": [
                {
                    "key": "foundation-milestone",
                    "position": 1,
                    "title": "Find your footing",
                    "objective": f"Build the minimum foundation needed to begin {desired_outcome}.",
                    "activities": [
                        {
                            "key": "foundation-lesson",
                            "position": 1,
                            "kind": "lesson",
                            "title": f"Map the essentials of {skill_area}",
                            "objective": "Recognize the core ideas, vocabulary, and decisions that matter first.",
                            "instructions": "Study a concise introduction, make a one-page map of the essential ideas, and note two questions to investigate.",
                            "estimated_minutes": 35,
                            "expected_evidence": [
                                {
                                    "key": "foundation-map-evidence",
                                    "kind": "artifact",
                                    "description": "A concise map of the essential ideas.",
                                    "success_criteria": [
                                        "Includes the main concepts in the learner's own words.",
                                        "Shows how at least two concepts connect.",
                                    ],
                                }
                            ],
                            "resource_searches": [
                                {
                                    "key": "foundation-resource-search",
                                    "position": 1,
                                    "title": "Beginner-friendly foundation",
                                    "purpose": "Introduce the core ideas with a practical orientation.",
                                    "search_query": f"{skill_area} beginner practical fundamentals guide",
                                    "preferred_formats": ["article", "video"],
                                    "selection_criteria": [
                                        "Current and accurate",
                                        "Clear for a beginner",
                                        "Includes a worked example",
                                    ],
                                }
                            ],
                            "exercises": [],
                        },
                        {
                            "key": "foundation-practice",
                            "position": 2,
                            "kind": "practice",
                            "title": "Try the smallest useful version",
                            "objective": "Use one core technique in a contained practice task.",
                            "instructions": "Complete a small practice attempt, record what happened, and revise it once using your observations.",
                            "estimated_minutes": 50,
                            "expected_evidence": [
                                {
                                    "key": "practice-attempt-evidence",
                                    "kind": "artifact",
                                    "description": "A completed first practice attempt and one revision.",
                                    "success_criteria": [
                                        "The attempt uses the selected core technique.",
                                        "The revision responds to a specific observation.",
                                    ],
                                }
                            ],
                            "resource_searches": [],
                            "exercises": [
                                {
                                    "key": "foundation-practice-exercise",
                                    "position": 1,
                                    "title": "Complete and revise a first attempt",
                                    "instructions": "Create the practice artifact, note one strength and one weakness, then make a focused revision.",
                                    "evidence_keys": ["practice-attempt-evidence"],
                                    "rubric": [
                                        {
                                            "key": "practice-completion-criterion",
                                            "label": "Useful first attempt",
                                            "description": "The artifact is complete enough to evaluate and the revision addresses observed evidence.",
                                            "evidence_key": "practice-attempt-evidence",
                                            "weight_percent": 100,
                                        }
                                    ],
                                    "max_attempts": 3,
                                }
                            ],
                        },
                    ],
                },
                {
                    "key": "application-milestone",
                    "position": 2,
                    "title": "Make it real",
                    "objective": f"Use the foundation to produce meaningful evidence toward {desired_outcome}.",
                    "activities": [
                        {
                            "key": "application-project",
                            "position": 3,
                            "kind": "project",
                            "title": "Build a focused project",
                            "objective": f"Create a small project that directly supports: {desired_outcome}.",
                            "instructions": "Choose a realistic scope, create the project in short passes, and keep a brief decision log.",
                            "estimated_minutes": 120,
                            "expected_evidence": [
                                {
                                    "key": "project-artifact-evidence",
                                    "kind": "artifact",
                                    "description": "A finished, reviewable project artifact.",
                                    "success_criteria": [
                                        "The project addresses the stated learning outcome.",
                                        "The result can be shown or demonstrated to another person.",
                                    ],
                                },
                                {
                                    "key": "project-reflection-evidence",
                                    "kind": "reflection",
                                    "description": "A short decision log and reflection.",
                                    "success_criteria": [
                                        "Explains one important choice.",
                                        "Identifies a concrete improvement for the next version.",
                                    ],
                                },
                            ],
                            "resource_searches": [
                                {
                                    "key": "project-example-search",
                                    "position": 1,
                                    "title": "Relevant project examples",
                                    "purpose": "Provide realistic references without prescribing a single answer.",
                                    "search_query": f"{skill_area} beginner project examples {desired_outcome}"[:300],
                                    "preferred_formats": ["article", "video", "documentation"],
                                    "selection_criteria": [
                                        "Shows the process as well as the result",
                                        "Uses accessible tools",
                                        "Matches a beginner-sized scope",
                                    ],
                                }
                            ],
                            "exercises": [
                                {
                                    "key": "application-project-exercise",
                                    "position": 1,
                                    "title": "Create and explain the project",
                                    "instructions": "Finish the project artifact and attach a short reflection explaining your choices and next improvement.",
                                    "evidence_keys": [
                                        "project-artifact-evidence",
                                        "project-reflection-evidence",
                                    ],
                                    "rubric": [
                                        {
                                            "key": "project-outcome-criterion",
                                            "label": "Outcome alignment",
                                            "description": "The finished artifact clearly supports the learner's intended outcome.",
                                            "evidence_key": "project-artifact-evidence",
                                            "weight_percent": 70,
                                        },
                                        {
                                            "key": "project-reflection-criterion",
                                            "label": "Thoughtful reflection",
                                            "description": "The reflection explains choices and names a specific next improvement.",
                                            "evidence_key": "project-reflection-evidence",
                                            "weight_percent": 30,
                                        },
                                    ],
                                    "max_attempts": 3,
                                }
                            ],
                        },
                        {
                            "key": "application-assessment",
                            "position": 4,
                            "kind": "assessment",
                            "title": "Review your route forward",
                            "objective": "Use evidence from the project to identify strengths and the most useful next step.",
                            "instructions": "Review the project against the rubric, demonstrate the result, and choose one follow-on challenge.",
                            "estimated_minutes": 45,
                            "expected_evidence": [
                                {
                                    "key": "assessment-review-evidence",
                                    "kind": "demonstration",
                                    "description": "A rubric-based project review and demonstration.",
                                    "success_criteria": [
                                        "Uses concrete evidence from the project.",
                                        "Names a realistic next challenge.",
                                    ],
                                }
                            ],
                            "resource_searches": [],
                            "exercises": [
                                {
                                    "key": "application-assessment-exercise",
                                    "position": 1,
                                    "title": "Demonstrate and self-assess",
                                    "instructions": "Demonstrate the result, score it against the criteria, and select a next challenge based on the evidence.",
                                    "evidence_keys": ["assessment-review-evidence"],
                                    "rubric": [
                                        {
                                            "key": "assessment-evidence-criterion",
                                            "label": "Evidence-based review",
                                            "description": "The review uses specific evidence and leads to a realistic next challenge.",
                                            "evidence_key": "assessment-review-evidence",
                                            "weight_percent": 100,
                                        }
                                    ],
                                    "max_attempts": 2,
                                }
                            ],
                        },
                    ],
                },
            ],
        }
        draft = validate_curriculum_payload(payload)
        logger.info(
            "curriculum_generation provider=deterministic model=demo duration_ms=0 request_id=demo goal_id=%s",
            goal_id,
        )
        return GeneratedCurriculum(
            draft=draft,
            provider_metadata={"provider": "deterministic", "model": "demo"},
        )


CURRICULUM_SYSTEM_INSTRUCTIONS = """You design practical, self-directed learning journeys.
Use only the learner goal snapshot and optional prior plan supplied. Keep the route achievable,
specific, and evidence-led. Every practice, project, and assessment needs an exercise. Resource
search entries are retrieval intents only: never invent URLs, publishers, or claims about a
specific source. Stable keys must be globally unique, lowercase, and durable. Activity positions
are contiguous across the whole journey, not restarted inside each milestone. If a change request
is supplied, revise the plan around it while preserving useful parts of the base plan. Return only
the supplied structured schema."""


def _response_refusal(response):
    direct = getattr(response, "refusal", None)
    if direct:
        return direct
    for output_item in getattr(response, "output", []) or []:
        for content_item in getattr(output_item, "content", []) or []:
            refusal = getattr(content_item, "refusal", None)
            if refusal:
                return refusal
    return None


def _safe_validation_summary(error):
    issues = getattr(error, "issues", ())
    if issues:
        return ",".join(f"{item.path}:{item.code}" for item in issues[:6])
    if hasattr(error, "errors"):
        return ",".join(
            f"{'.'.join(str(part) for part in issue.get('loc', ()))}:{issue.get('type', 'invalid')}"
            for issue in error.errors(
                include_url=False,
                include_context=False,
                include_input=False,
            )[:6]
        )
    return "unknown"


class OpenAICurriculumGenerationProvider:
    def __init__(self, client=None):
        if not settings.OPENAI_API_KEY and client is None:
            raise CurriculumProviderConfigurationError("OpenAI is not configured.")
        if client is None:
            from openai import OpenAI

            client = OpenAI(
                api_key=settings.OPENAI_API_KEY,
                timeout=settings.CURRICULUM_TIMEOUT_SECONDS,
            )
        self.client = client

    def generate(
        self,
        *,
        goal_id,
        goal_snapshot,
        base_version,
        change_request,
    ):
        payload = {
            "goal": goal_snapshot,
            "base_version": base_version,
            "change_request": change_request or None,
        }
        started = perf_counter()
        request_id = None
        for attempt in range(2):
            try:
                response = self.client.responses.parse(
                    model=settings.CURRICULUM_MODEL,
                    reasoning={"effort": settings.CURRICULUM_REASONING_EFFORT},
                    input=[
                        {"role": "system", "content": CURRICULUM_SYSTEM_INSTRUCTIONS},
                        {"role": "user", "content": json.dumps(payload)},
                    ],
                    text_format=CurriculumPlanDraft,
                    max_output_tokens=settings.CURRICULUM_MAX_OUTPUT_TOKENS,
                    store=False,
                )
                request_id = getattr(response, "_request_id", None)
                if getattr(response, "status", None) == "incomplete":
                    raise CurriculumProviderIncompleteError(
                        "The model response was incomplete."
                    )
                refusal = _response_refusal(response)
                if refusal:
                    raise CurriculumProviderRefusalError(
                        "The model declined the curriculum request."
                    )
                parsed = getattr(response, "output_parsed", None)
                if parsed is None:
                    raise CurriculumProviderOutputError(
                        "The model returned no curriculum."
                    )
                draft = validate_curriculum_payload(
                    parsed.model_dump(mode="json")
                    if isinstance(parsed, CurriculumPlanDraft)
                    else parsed
                )
                logger.info(
                    "curriculum_generation provider=openai model=%s duration_ms=%d request_id=%s goal_id=%s",
                    settings.CURRICULUM_MODEL,
                    (perf_counter() - started) * 1000,
                    request_id,
                    goal_id,
                )
                return GeneratedCurriculum(
                    draft=draft,
                    provider_metadata={
                        "provider": "openai",
                        "model": settings.CURRICULUM_MODEL,
                        "reasoning_effort": settings.CURRICULUM_REASONING_EFFORT,
                        "request_id": request_id,
                    },
                )
            except (
                CurriculumProviderRefusalError,
                CurriculumProviderIncompleteError,
            ) as error:
                category = (
                    "refusal"
                    if isinstance(error, CurriculumProviderRefusalError)
                    else "incomplete"
                )
                logger.warning(
                    "curriculum_generation provider=openai model=%s duration_ms=%d request_id=%s goal_id=%s error_category=%s",
                    settings.CURRICULUM_MODEL,
                    (perf_counter() - started) * 1000,
                    request_id,
                    goal_id,
                    category,
                )
                raise
            except (CurriculumValidationError, ValidationError, CurriculumProviderOutputError) as error:
                if attempt == 0:
                    continue
                logger.warning(
                    "curriculum_generation provider=openai model=%s duration_ms=%d request_id=%s goal_id=%s error_category=invalid_output validation_issues=%s",
                    settings.CURRICULUM_MODEL,
                    (perf_counter() - started) * 1000,
                    request_id,
                    goal_id,
                    _safe_validation_summary(error),
                )
                raise CurriculumProviderOutputError(
                    "The model returned an invalid curriculum."
                ) from error
            except Exception as error:
                error_name = type(error).__name__
                provider_error_code = getattr(error, "code", None)
                if error_name in {"APITimeoutError", "TimeoutError"}:
                    category = "timeout"
                    mapped_error = CurriculumProviderTimeoutError(
                        "Curriculum generation timed out."
                    )
                elif error_name == "RateLimitError":
                    if provider_error_code in {
                        "credit_balance_exhausted",
                        "organization_spend_limit_exceeded",
                        "organization_usage_limit_exceeded",
                        "project_spend_limit_exceeded",
                    }:
                        category = "quota_exhausted"
                        mapped_error = CurriculumProviderQuotaError(
                            "The curriculum provider account has no available quota."
                        )
                    else:
                        category = "rate_limit"
                        mapped_error = CurriculumProviderRateLimitError(
                            "Curriculum generation is rate limited."
                        )
                elif error_name == "LengthFinishReasonError":
                    category = "incomplete"
                    mapped_error = CurriculumProviderIncompleteError(
                        "The model response was incomplete."
                    )
                else:
                    category = "upstream_failure"
                    mapped_error = CurriculumProviderUnavailableError(
                        "The curriculum provider is unavailable."
                    )
                logger.warning(
                    "curriculum_generation provider=openai model=%s duration_ms=%d request_id=%s goal_id=%s error_category=%s provider_error_code=%s",
                    settings.CURRICULUM_MODEL,
                    (perf_counter() - started) * 1000,
                    getattr(error, "request_id", request_id),
                    goal_id,
                    category,
                    provider_error_code,
                )
                raise mapped_error from error
        raise CurriculumProviderOutputError("The model returned an invalid curriculum.")


def get_curriculum_generation_provider():
    provider_name = settings.CURRICULUM_GENERATION_PROVIDER
    if provider_name == "deterministic":
        return DeterministicCurriculumGenerationProvider()
    if provider_name == "openai":
        return OpenAICurriculumGenerationProvider()
    raise CurriculumProviderConfigurationError(
        f"Unknown curriculum generation provider: {provider_name}"
    )
