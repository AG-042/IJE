"""Validated, injectable providers for activity lesson generation."""

import json
import logging
import re
import time
from dataclasses import dataclass
from typing import Annotated, Literal

from django.conf import settings
from accounts.pilot import reserve_pilot_ai_call
from pydantic import BaseModel, ConfigDict, Field, ValidationError, model_validator

logger = logging.getLogger(__name__)
URL_PATTERN = re.compile(r"(?:https?://|www\.)", re.IGNORECASE)


class LessonProviderError(Exception):
    pass


class LessonProviderConfigurationError(LessonProviderError):
    pass


class LessonProviderOutputError(LessonProviderError):
    pass


class LessonProviderRefusalError(LessonProviderError):
    pass


class LessonProviderIncompleteError(LessonProviderError):
    pass


class LessonProviderTimeoutError(LessonProviderError):
    pass


class LessonProviderRateLimitError(LessonProviderError):
    pass


class LessonProviderUnavailableError(LessonProviderError):
    pass


class StrictLessonModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class LessonSection(StrictLessonModel):
    heading: str = Field(min_length=1, max_length=120)
    body: str = Field(min_length=1, max_length=3000)
    steps: list[Annotated[str, Field(min_length=1, max_length=2500)]] = Field(
        default_factory=list,
        max_length=8,
    )
    checkpoint: str | None = Field(default=None, min_length=1, max_length=500)


class LessonDraft(StrictLessonModel):
    schema_version: Literal["1.0"] = "1.0"
    introduction: str = Field(min_length=1, max_length=1200)
    sections: list[LessonSection] = Field(min_length=1, max_length=6)
    takeaways: list[Annotated[str, Field(min_length=1, max_length=400)]] = Field(
        min_length=1,
        max_length=5,
    )
    next_action: str = Field(min_length=1, max_length=500)

    @model_validator(mode="after")
    def reject_urls(self):
        values = [self.introduction, self.next_action, *self.takeaways]
        for section in self.sections:
            values.extend([section.heading, section.body, *(section.steps or [])])
            if section.checkpoint:
                values.append(section.checkpoint)
        if any(URL_PATTERN.search(value) for value in values):
            raise ValueError("Lesson content must not include URLs.")
        return self


def render_lesson_markdown(draft):
    lines = [draft.introduction]
    for section in draft.sections:
        lines.extend(["", f"## {section.heading}", "", section.body])
        if section.steps:
            lines.append("")
            lines.extend(
                f"{position}. {step}"
                for position, step in enumerate(section.steps, start=1)
            )
        if section.checkpoint:
            lines.extend(["", f"**Checkpoint:** {section.checkpoint}"])
    lines.extend(["", "## Keep in mind", ""])
    lines.extend(f"- {takeaway}" for takeaway in draft.takeaways)
    lines.extend(["", "## Next action", "", draft.next_action])
    return "\n".join(lines).strip()


@dataclass(frozen=True)
class LessonGenerationResult:
    draft: LessonDraft
    provider_metadata: dict


def _bounded_text(value, max_length):
    text = str(value or "").strip()
    if len(text) <= max_length:
        return text
    return f"{text[: max_length - 1].rstrip()}…"


class DeterministicLessonGenerationProvider:
    name = "deterministic"

    def generate(self, *, activity_id, context, request_id):
        activity = context["activity"]
        kind = activity["kind"]
        kind_guidance = {
            "lesson": ("See the idea in action", "Work through one small example before applying the idea yourself."),
            "practice": ("Try a supported first pass", "Follow the small steps once, then repeat them without looking back."),
            "project": ("Build it in small checkpoints", "Complete one checkpoint at a time and verify it before moving on."),
            "assessment": ("Check what you can do", "Use the criteria to review your work without changing the standard."),
        }
        heading, guidance = kind_guidance.get(kind, kind_guidance["lesson"])
        evidence = activity.get("expected_evidence") or []
        evidence_note = (
            f"Your evidence for this step is: {evidence[0]['description']}."
            if evidence
            else "Finish with something observable that shows the objective is met."
        )
        draft = LessonDraft(
            introduction=f"This guide helps you {activity['objective'].rstrip('.').lower()}. It stays focused on this activity rather than turning the task into a full course.",
            sections=[
                LessonSection(
                    heading="Orient yourself",
                    body=f"The goal of this step is to {activity['objective'].rstrip('.').lower()}. Start from what you already have and keep the scope small enough to inspect as you go.",
                    steps=[_bounded_text(activity["instructions"], 2500)],
                    checkpoint="Can you describe what a successful result for this activity looks like?",
                ),
                LessonSection(
                    heading=heading,
                    body=guidance,
                    steps=["Take the smallest useful action.", "Inspect the result before adding another change."],
                    checkpoint=_bounded_text(evidence_note, 500),
                ),
            ],
            takeaways=[
                "Keep every action tied to the activity objective.",
                "Use observable evidence instead of guessing whether the step worked.",
            ],
            next_action=_bounded_text(activity["instructions"], 500),
        )
        return LessonGenerationResult(
            draft=draft,
            provider_metadata={"provider": self.name, "model": "deterministic-v1"},
        )


SYSTEM_PROMPT = """You create one safe, practical lesson for a learner's current activity.
Return only the structured lesson. Teach exactly what is needed to complete this activity.
Adapt depth to the learner and activity: simple bounded tasks need concise guides; difficult
or beginner tasks need definitions, setup, a guided example, and checkpoints before independent
work. Do not expand a small task into a course or repeat the whole journey.

For lesson activities, explain the essential concept and a small example. For practice, provide
just-in-time teaching, one supported pass, then an independent attempt. For projects, provide
setup, small implementation checkpoints, likely mistakes, and a completion check. For assessments,
provide review and self-check guidance without revealing answers.

Tie every section to the objective, instructions, evidence, and exercises supplied. Respect the
learner's starting point, preferences, time, and constraints. Do not invent current prices,
availability, citations, sources, or URLs. Resource links are handled separately after verification.
Use plain Markdown-compatible text inside fields, but do not emit HTML or Markdown headings.
"""


def _refusal(response):
    for item in getattr(response, "output", []) or []:
        for content in getattr(item, "content", []) or []:
            if getattr(content, "refusal", None):
                return content.refusal
    return getattr(response, "refusal", None)


def _provider_code(error):
    direct = getattr(error, "code", None)
    if direct:
        return direct
    body = getattr(error, "body", None)
    if isinstance(body, dict):
        nested = body.get("error")
        return body.get("code") or (nested.get("code") if isinstance(nested, dict) else None)
    return getattr(body, "code", None)


class OpenAILessonGenerationProvider:
    name = "openai"

    def __init__(self, client=None):
        if not settings.OPENAI_API_KEY and client is None:
            raise LessonProviderConfigurationError("OPENAI_API_KEY is required.")
        if client is None:
            from openai import OpenAI

            client = OpenAI(
                api_key=settings.OPENAI_API_KEY,
                max_retries=0 if settings.PILOT_ACCESS_REQUIRED else 2,
                timeout=settings.LESSON_TIMEOUT_SECONDS,
            )
        self.client = client

    def generate(self, *, activity_id, context, request_id):
        started = time.monotonic()
        last_validation = None
        for attempt in range(2):
            # Count each provider request, including retries. Allow the pilot's
            # 429 to propagate without treating it as an OpenAI failure.
            reserve_pilot_ai_call()
            response = None
            try:
                response = self.client.responses.parse(
                    model=settings.LESSON_MODEL,
                    reasoning={"effort": settings.LESSON_REASONING_EFFORT},
                    max_output_tokens=settings.LESSON_MAX_OUTPUT_TOKENS,
                    store=False,
                    input=[
                        {"role": "system", "content": SYSTEM_PROMPT},
                        {"role": "user", "content": json.dumps(context, default=str)},
                    ],
                    text_format=LessonDraft,
                )
                request_ref = getattr(response, "_request_id", None)
                if getattr(response, "status", None) != "completed":
                    logger.warning(
                        "lesson_generation provider=openai model=%s duration_ms=%d request_id=%s activity_id=%s error_category=incomplete",
                        settings.LESSON_MODEL,
                        int((time.monotonic() - started) * 1000),
                        request_ref,
                        activity_id,
                    )
                    raise LessonProviderIncompleteError("Lesson response was incomplete.")
                if _refusal(response):
                    logger.warning(
                        "lesson_generation provider=openai model=%s duration_ms=%d request_id=%s activity_id=%s error_category=refusal",
                        settings.LESSON_MODEL,
                        int((time.monotonic() - started) * 1000),
                        request_ref,
                        activity_id,
                    )
                    raise LessonProviderRefusalError("Lesson request was refused.")
                try:
                    draft = LessonDraft.model_validate(response.output_parsed)
                except (ValidationError, TypeError, ValueError) as error:
                    last_validation = error
                    if attempt == 0:
                        continue
                    logger.warning(
                        "lesson_generation provider=openai model=%s duration_ms=%d request_id=%s activity_id=%s error_category=invalid_output",
                        settings.LESSON_MODEL,
                        int((time.monotonic() - started) * 1000),
                        request_ref,
                        activity_id,
                    )
                    raise LessonProviderOutputError("Invalid lesson output.") from error
                duration = int((time.monotonic() - started) * 1000)
                logger.info(
                    "lesson_generation provider=openai model=%s duration_ms=%d request_id=%s activity_id=%s error_category=none",
                    settings.LESSON_MODEL,
                    duration,
                    request_ref,
                    activity_id,
                )
                return LessonGenerationResult(
                    draft=draft,
                    provider_metadata={
                        "provider": self.name,
                        "model": settings.LESSON_MODEL,
                        "request_id": request_ref,
                    },
                )
            except (LessonProviderRefusalError, LessonProviderIncompleteError):
                raise
            except LessonProviderOutputError:
                raise
            except Exception as error:
                name = error.__class__.__name__.lower()
                code = _provider_code(error)
                if "timeout" in name:
                    mapped = LessonProviderTimeoutError("Lesson generation timed out.")
                    category = "timeout"
                elif "ratelimit" in name or code in {"rate_limit_exceeded", "credit_balance_exhausted"}:
                    mapped = LessonProviderRateLimitError("Lesson provider rate limited.")
                    category = "rate_limit"
                else:
                    mapped = LessonProviderUnavailableError("Lesson provider unavailable.")
                    category = "upstream"
                logger.warning(
                    "lesson_generation provider=openai model=%s duration_ms=%d request_id=%s activity_id=%s error_category=%s provider_error_code=%s",
                    settings.LESSON_MODEL,
                    int((time.monotonic() - started) * 1000),
                    getattr(response, "_request_id", None),
                    activity_id,
                    category,
                    code,
                )
                raise mapped from error
        raise LessonProviderOutputError("Invalid lesson output.") from last_validation


def get_lesson_generation_provider():
    provider = settings.LESSON_GENERATION_PROVIDER
    if provider == "deterministic":
        return DeterministicLessonGenerationProvider()
    if provider == "openai":
        return OpenAILessonGenerationProvider()
    raise LessonProviderConfigurationError(f"Unknown lesson provider: {provider}")
