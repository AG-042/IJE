from hashlib import sha256
from unittest.mock import patch

from django.test import override_settings
from rest_framework.test import APITestCase

from .models import PilotBudget, PilotInvite, User
from .pilot import PILOT_LEARNER, PilotLimitReached, reserve_pilot_ai_call


@override_settings(PILOT_ACCESS_REQUIRED=True)
class PilotTests(APITestCase):
    password = "Strong-test-credential-only-749!"
    code = "sample-test-invite"

    def setUp(self):
        self.invite = PilotInvite.objects.create(digest=sha256(self.code.encode()).hexdigest())

    def register(self, email, code=None):
        payload = {"email": email, "password": self.password}
        if code is not None:
            payload["invite_code"] = code
        return self.client.post("/api/v1/auth/register/", payload, format="json")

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

    @override_settings(GOAL_INTERPRETATION_PROVIDER="openai", OPENAI_API_KEY="test-key", PILOT_TOTAL_AI_CALLS=0)
    @patch("openai.OpenAI")
    def test_exhausted_cap_prevents_provider_call(self, openai):
        self.assertEqual(self.register("member@example.test", self.code).status_code, 201)
        self.client.force_authenticate(User.objects.get())
        response = self.client.post("/api/v1/onboarding/interpret/",
                                    {"goal": "Learn to trim one clip in CapCut on my phone.", "current_step": 0}, format="json")
        self.assertEqual(response.status_code, 429, response.data)
        openai.return_value.responses.parse.assert_not_called()
