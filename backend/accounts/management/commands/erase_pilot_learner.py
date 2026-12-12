"""Remove a verified pilot learner from the pilot database only."""

from uuid import UUID

from django.conf import settings
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from accounts.models import PilotBudget, PilotInvite, User


class Command(BaseCommand):
    help = "Dry-run or erase one pilot account after verifying the request offline."

    def add_arguments(self, parser):
        parser.add_argument("learner_id", type=UUID)
        parser.add_argument("--confirm-erasure", action="store_true")

    @transaction.atomic
    def handle(self, learner_id, confirm_erasure, **options):
        if not settings.PILOT_ACCESS_REQUIRED:
            raise CommandError("Erasure command is limited to the isolated pilot.")
        PilotBudget.objects.filter(name="capcut-pilot").select_for_update().first()
        learner = User.objects.select_for_update().filter(pk=learner_id, is_staff=False, is_superuser=False).first()
        invite = PilotInvite.objects.select_for_update().filter(learner_id=learner_id).first()
        if learner is None or invite is None:
            raise CommandError("No matching pilot learner found; no data changed.")
        if not confirm_erasure:
            self.stdout.write("Dry run: one pilot learner and a linked invite match.")
            return
        # Retire the code so deletion cannot make a previously used code valid again.
        invite.learner = None
        invite.enabled = False
        invite.terms_version = ""
        invite.terms_accepted_at = None
        invite.save(update_fields=["learner", "enabled", "terms_version", "terms_accepted_at"])
        _, removed = learner.delete()
        self.stdout.write(f"Pilot erasure completed. Removed {sum(removed.values())} database rows.")
