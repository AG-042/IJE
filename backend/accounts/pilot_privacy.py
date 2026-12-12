"""Minimum privacy controls for the adult-only CapCut pilot."""

import re
from collections.abc import Mapping

from django.conf import settings
from rest_framework.exceptions import ValidationError

PILOT_TERMS_VERSION = "2026-12-12-v1"

_EMAIL = re.compile(r"(?i)\b[A-Z0-9._%+\-]+@[A-Z0-9.\-]+\.[A-Z]{2,63}\b")
_PHONE = re.compile(r"(?<![\w\-])(?:\+[1-9](?:[ ().\-]*\d){7,14}|0[789](?:[ ().\-]*\d){9})(?![\w\-])")


def guard_pilot_text(value):
    """Block obvious contact details before persistence or vendor processing."""
    if not settings.PILOT_ACCESS_REQUIRED:
        return
    parts = [value]
    while parts:
        item = parts.pop()
        if isinstance(item, Mapping):
            parts.extend(item.values())
        elif isinstance(item, (list, tuple)):
            parts.extend(item)
        elif isinstance(item, str) and (_EMAIL.search(item) or _PHONE.search(item)):
            raise ValidationError({"detail": "Remove the email address or phone number before continuing."})
