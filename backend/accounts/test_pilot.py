from hashlib import sha256
from io import StringIO
from unittest.mock import patch

from django.core.management import CommandError, call_command
from django.test import override_settings
from rest_framework.test import APITestCase

from learning.models import Goal

from .models import PilotBudget, PilotInvite, User
from .pilot_privacy import PILOT_TERMS_VERSION
from .pilot import PILOT_LEARNER, PilotLimitReached, reserve_pilot_ai_call


@override_settings(PILOT_ACCESS_REQUIRED=True)
class PilotTests(APITestCase):
    password = "Strong-test-credential-only-749!"
    code = "sample-test-invite"

    def setUp(self):
        self.invite = PilotInvite.objects.create(digest=sha256(self.code.encode()).hexdigest())

    def register(self, email, code=None, **overrides):
        payload = {"email": email, "password": self.password,
                   "pilot_terms_version": PILOT_TERMS_VERSION, "pilot_age_confirmed": True}
        payload.update(overrides)
        if code is not None:
            payload["invite_code"] = code
        return self.client.post("/api/v1/auth/register/", payload, format="json")

    def test_pilot_requires_current_terms_and_adult_attestation(self):
        self.assertEqual(self.register("first@example.test", self.code, pilot_terms_version="old").status_code, 400)
        self.assertEqual(self.register("first@example.test", self.code, pilot_age_confirmed=False).status_code, 400)
        self.assertEqual(self.register("first@example.test", self.code).status_code, 201)
        self.invite.refresh_from_db()
        self.assertEqual(self.invite.terms_version, PILOT_TERMS_VERSION)
        self.assertIsNotNone(self.invite.terms_accepted_at)

    def test_erase_pilot_learner_retires_code_and_deletes_learning_records(self):
        self.assertEqual(self.register("erase@example.test", self.code).status_code, 201)
        member = User.objects.get(email="erase@example.test")
        goal = Goal.objects.create(learner=member, title="Trim one clip")
        call_command("erase_pilot_learner", str(member.pk), stdout=StringIO())
        self.assertTrue(Goal.objects.filter(pk=goal.pk).exists())
        call_command("erase_pilot_learner", str(member.pk), confirm_erasure=True, stdout=StringIO())
        self.assertFalse(User.objects.filter(pk=member.pk).exists())
        self.assertFalse(Goal.objects.filter(pk=goal.pk).exists())
        self.invite.refresh_from_db()
        self.assertFalse(self.invite.enabled)
        self.assertIsNone(self.invite.learner_id)
        self.assertIsNone(self.invite.terms_accepted_at)

    def test_deploy_can_rotate_only_unused_codes(self):
        new_digests = [str(x) * 64 for x in range(1, 6)]
        original = self.invite.pk
        with patch.dict("os.environ", {"IJE_PILOT_INVITE_DIGESTS": ",".join(new_digests)}):
            call_command("seed_pilot_invites", stdout=StringIO())
        self.assertEqual(set(PilotInvite.objects.values_list("digest", flat=True)), set(new_digests))
        self.assertFalse(PilotInvite.objects.filter(pk=original).exists())
        PilotInvite.objects.filter(pk=new_digests[0]).update(enabled=False)
        replacement = ["a" * 64, *new_digests[1:]]
        with patch.dict("os.environ", {"IJE_PILOT_INVITE_DIGESTS": ",".join(replacement)}):
            with self.assertRaises(CommandError):
                call_command("seed_pilot_invites", stdout=StringIO())
        self.assertEqual(set(PilotInvite.objects.values_list("digest", flat=True)), set(new_digests))

    def test_one_use_and_no_public_signup(self):
        self.assertEqual(self.register("first@example.test").status_code, 400)
        self.assertEqual(self.register("first@example.test", "nope").status_code, 400)
        response = self.register("first@example.test", self.code)
        self.assertEqual(response.status_code, 201, response.data)
        self.assertNotIn("invite_code", response.data)
        self.assertEqual(self.register("second@example.test", self.code).status_code, 400)
        self.assertEqual(User.objects.count(), 1)

    @patch("accounts.views.verify_google_credential")
    def test_google_signup_cannot_bypass_pilot(self, verify):
        self.assertEqual(self.client.post("/api/v1/auth/google/", {}, format="json").status_code, 403)
        verify.assert_not_called()

    def test_anonymous_and_uninvited_accounts_cannot_interpret(self):
        path = "/api/v1/onboarding/interpret/"
        self.assertEqual(self.client.post(path, {}).status_code, 401)
        user = User.objects.create_user(email="outsider@example.test", password=self.password)
        self.client.force_authenticate(user)
        self.assertEqual(self.client.post(path, {}).status_code, 403)

    @override_settings(PILOT_LEARNER_AI_CALLS=1, PILOT_TOTAL_AI_CALLS=2)
    def test_caps_do_not_count_blocked_calls(self):
        user = User.objects.create_user(email="first@example.test", password=self.password)
        self.invite.learner = user
        self.invite.save()
        second = User.objects.create_user(email="second@example.test", password=self.password)
        PilotInvite.objects.create(digest="a" * 64, learner=second)
        third = User.objects.create_user(email="third@example.test", password=self.password)
        PilotInvite.objects.create(digest="b" * 64, learner=third)
        for member, should_allow in [(user, True), (user, False), (second, True), (third, False)]:
            token = PILOT_LEARNER.set(member.pk)
            try:
                if should_allow:
                    reserve_pilot_ai_call()
                else:
                    with self.assertRaises(PilotLimitReached):
                        reserve_pilot_ai_call()
            finally:
                PILOT_LEARNER.reset(token)
        self.assertEqual(PilotBudget.objects.get().ai_calls, 2)
        self.invite.refresh_from_db()
        self.assertEqual(self.invite.ai_calls, 1)

    @patch("learning.views.get_goal_interpretation_provider")
    def test_contact_details_blocked_before_goal_provider(self, provider):
        self.assertEqual(self.register("member@example.test", self.code).status_code, 201)
        self.client.force_authenticate(User.objects.get())
        for goal in ("Edit a clip and email x@example.com", "Edit a clip for 0801 234 5678"):
            with self.subTest(goal=goal):
                response = self.client.post("/api/v1/onboarding/interpret/", {"goal": goal, "current_step": 0}, format="json")
                self.assertEqual(response.status_code, 400, response.data)
        provider.assert_not_called()

    @override_settings(GOAL_INTERPRETATION_PROVIDER="openai", OPENAI_API_KEY="test-key", PILOT_TOTAL_AI_CALLS=0)
    @patch("openai.OpenAI")
    def test_exhausted_cap_prevents_provider_call(self, openai):
        self.assertEqual(self.register("member@example.test", self.code).status_code, 201)
        self.client.force_authenticate(User.objects.get())
        response = self.client.post("/api/v1/onboarding/interpret/",
                                    {"goal": "Learn to trim one clip in CapCut on my phone.", "current_step": 0}, format="json")
        self.assertEqual(response.status_code, 429, response.data)
        openai.return_value.responses.parse.assert_not_called()
