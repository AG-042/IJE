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
        seats = {seat.digest: seat for seat in PilotInvite.objects.select_for_update().order_by("digest")}
        removed = [seats[digest] for digest in seats.keys() - digests]
        if any(
            seat.learner_id is not None or not seat.enabled or seat.ai_calls or seat.terms_accepted_at
            for seat in removed
        ):
            raise CommandError("The new list would replace a used or retired invite. No seats changed.")
        # Operators can replace an unused code by changing its digest in the deployment
        # settings. Claimed and retired seats must remain in the list across releases.
        if removed:
            PilotInvite.objects.filter(digest__in=[seat.digest for seat in removed]).delete()
        PilotInvite.objects.bulk_create([PilotInvite(digest=digest) for digest in digests - seats.keys()])
        self.stdout.write("Pilot invite seats are ready.")
