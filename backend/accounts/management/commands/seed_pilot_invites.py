"""Idempotently provision exactly five pilot seats from server-side digests."""

import os
import re

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from accounts.models import PilotBudget, PilotInvite


class Command(BaseCommand):
    help = "Provision the five invite seats for the isolated pilot."

    @transaction.atomic
    def handle(self, *args, **options):
        if not settings.PILOT_ACCESS_REQUIRED:
            return
        digests = {p.strip() for p in os.environ.get("IJE_PILOT_INVITE_DIGESTS", "").split(",")}
        if len(digests) != 5 or not all(re.fullmatch(r"[a-f0-9]{64}", p) for p in digests):
            raise CommandError("Configure exactly five unique invite digests before deploying the pilot.")
        PilotBudget.objects.get_or_create(name="capcut-pilot")
        PilotBudget.objects.select_for_update().get(name="capcut-pilot")
        existing = set(PilotInvite.objects.values_list("digest", flat=True))
        if existing - digests:
            raise CommandError("The pilot list has changed; do not seed extra seats on an existing database.")
        PilotInvite.objects.bulk_create([PilotInvite(digest=digest) for digest in digests - existing])
        self.stdout.write("Pilot invite seats are ready.")
