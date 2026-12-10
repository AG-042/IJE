from unittest.mock import patch
from uuid import uuid4

from django.test import override_settings
from rest_framework.test import APITestCase

from accounts.models import User

from .models import Activity, ActivityProgress, Goal, Message
from .test_journey_workspace import active_journey


@override_settings(LESSON_COACH_ENABLED=True, LESSON_COACH_AI_ENABLED=False)
class LessonCoachTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="coach@example.test")
        self.goal, _, _, self.first, self.second = active_journey(self.user)
        self.client.force_authenticate(self.user)

    def url(self, activity=None, goal=None):
        return f"/api/v1/goals/{(goal or self.goal).pk}/journey/activities/{(activity or self.first).pk}/coach/"

    def say(self, message, *, activity=None, goal=None, request_id=None, expected=200):
        data = {"message": message, "request_id": str(request_id or uuid4())}
        response = self.client.post(self.url(activity, goal), data, format="json")
        self.assertEqual(response.status_code, expected, response.data)
        return response.data

    def test_beginner_question_does_not_replace_current_question(self):
        original = self.client.get(self.url()).data
        answered = self.say("What is a database?")
        self.assertIn("keeps information", answered["card"]["explanation"])
        self.assertEqual(answered["card"]["question"], original["card"]["question"])
        self.assertEqual(answered["known"], {})
        self.assertEqual(self.client.get(self.url()).data, answered)

    def test_static_and_full_stack_get_different_paths_and_host_switch_is_saved(self):
        self.say("Plain HTML/CSS")
        static = self.say("Compare free or low-cost options")
        self.assertIn("GitHub Pages", static["card"]["explanation"])
        self.assertNotIn("Connect the database", static["path"])
        self.say("I chose GitHub Pages")
        saved = self.say("It works")
        self.assertIn("private browser", saved["card"]["action"])
        self.say("I switched to Cloudflare Pages")
        self.assertEqual(self.client.get(self.url()).data["known"]["host"], "Cloudflare Pages")

        other_goal, _, _, another, _ = active_journey(self.user)
        self.say("Next.js + Django + Postgres", activity=another, goal=other_goal)
        full = self.say("Compare free or low-cost options", activity=another, goal=other_goal)
        self.assertIn("Render", full["card"]["explanation"])
        self.assertIn("Connect the database", full["path"])
        self.assertNotIn("GitHub Pages", full["card"]["explanation"])

    def test_capcut_same_flow_reuses_context_across_activities(self):
        goal = Goal.objects.create(learner=self.user, title="Edit a video in CapCut", description="Make a short CapCut edit")
        _, _, _, first, second = active_journey(self.user, goal=goal)
        first.title = "Practice one trim"
        first.kind = Activity.Kind.PRACTICE
        first.save()
        second.title = "Export the edit"
        second.save()
        phone = self.say("Phone", activity=first, goal=goal)
        self.assertIn("Tap", phone["card"]["action"])
        unknown = self.say("What does trim mean?", activity=first, goal=goal)
        self.assertIn("shortens", unknown["card"]["explanation"])
        missing = self.say("I don't have footage", activity=first, goal=goal)
        self.assertIn("five-second clip", missing["card"]["action"])
        self.say("I added a clip", activity=first, goal=goal)
        desktop = self.say("My laptop instead", activity=first, goal=goal)
        self.assertIn("Select", desktop["card"]["action"])
        self.assertIn("switched", desktop["card"]["adjustment"])
        reopened = self.client.get(self.url(second, goal)).data
        self.assertEqual(reopened["known"]["device"], "Computer")
        self.assertIn("export", reopened["card"]["action"])
        self.assertEqual(ActivityProgress.objects.count(), 0)

    def test_auth_secrets_and_retry_are_safe(self):
        self.client.force_authenticate(None)
        self.assertEqual(self.client.get(self.url()).status_code, 401)
        self.client.force_authenticate(User.objects.create_user(email="outsider@example.test"))
        self.assertEqual(self.client.get(self.url()).status_code, 404)
        self.client.force_authenticate(self.user)
        self.say("My password = synthetic-never-save", expected=400)
        request_id = uuid4()
        self.say("Plain HTML/CSS", request_id=request_id)
        self.say("Plain HTML/CSS", request_id=request_id)
        self.assertEqual(Message.objects.count(), 1)

    @override_settings(LESSON_COACH_AI_ENABLED=True)
    @patch("learning.coach_views.explain_blocker")
    def test_unfamiliar_blocker_can_use_bounded_provider_without_updating_progress(self, explain):
        from .services.lesson_coach import card
        explain.return_value = card(explanation="Is the error on the host or in your browser?")
        self.say("Plain HTML/CSS")
        self.say("I picked GitHub Pages")
        result = self.say("Why did my build fail?")
        explain.assert_called_once()
        self.assertEqual(result["known"]["host"], "GitHub Pages")
        self.assertEqual(ActivityProgress.objects.count(), 0)

    @override_settings(LESSON_COACH_ENABLED=False)
    def test_disabled_route_is_not_exposed(self):
        self.assertEqual(self.client.get(self.url()).status_code, 404)
        public_detail = self.client.get(self.url().removesuffix("coach/")).data
        self.assertFalse(public_detail["activity"]["lesson_coach"])


@override_settings(
    PILOT_ACCESS_REQUIRED=True, LESSON_COACH_ENABLED=True,
    LESSON_COACH_AI_ENABLED=True, PILOT_LEARNER_AI_CALLS=1, PILOT_TOTAL_AI_CALLS=1,
)
class PilotLessonCoachTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="pilot-coach@example.test")
        self.goal, _, _, self.first, _ = active_journey(self.user)
        self.url = f"/api/v1/goals/{self.goal.pk}/journey/activities/{self.first.pk}/coach/"
        self.client.force_authenticate(self.user)

    def post(self, message, request_id=None):
        return self.client.post(self.url, {"message": message, "request_id": str(request_id or uuid4())}, format="json")

    def test_uninvited_user_cannot_read_or_write_the_coach(self):
        self.assertEqual(self.client.get(self.url).status_code, 403)
        self.assertEqual(self.post("Plain HTML/CSS").status_code, 403)
        self.assertFalse(Message.objects.exists())

    @patch("learning.coach_views.explain_blocker")
    def test_counts_only_provider_call_and_saves_guidance_after_the_cap(self, explain):
        from accounts.models import PilotBudget, PilotInvite
        from .services.lesson_coach import card

        seat = PilotInvite.objects.create(digest="b" * 64, learner=self.user)
        explain.return_value = card(explanation="Is the error on the host or in your browser?")
        self.assertEqual(self.post("Plain HTML/CSS").status_code, 200)
        self.assertEqual(self.post("I picked GitHub Pages").status_code, 200)
        request_id = uuid4()
        answer = self.post("Why did my build fail?", request_id)
        self.assertEqual(answer.status_code, 200, answer.data)
        self.assertEqual(self.post("Why did my build fail?", request_id).data, answer.data)
        blocked = self.post("Why did my build fail again?")
        self.assertEqual(blocked.status_code, 200, blocked.data)
        self.assertIn("pilot AI limit", blocked.data["card"]["explanation"])
        self.assertEqual(self.client.get(self.url).data, blocked.data)
        explain.assert_called_once()
        self.assertEqual(PilotBudget.objects.get().ai_calls, 1)
        seat.refresh_from_db()
        self.assertEqual(seat.ai_calls, 1)
        self.assertFalse(Message.objects.filter(metadata__status="pending").exists())
