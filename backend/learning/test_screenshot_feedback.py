from io import BytesIO
from unittest.mock import patch

from django.test import override_settings
from PIL import Image
from rest_framework.test import APITestCase

from accounts.models import User

from .models import Activity, Feedback, Submission
from .services.screenshot_feedback import ReviewDraft
from .test_journey_workspace import active_journey


@override_settings(CAPCUT_PILOT_ENABLED=True)
class ScreenshotFeedbackTests(APITestCase):
    def setUp(self):
        self.user = User.objects.create_user(email="pilot@example.test", password="test-only-password")
        self.client.force_authenticate(self.user)
        self.goal, self.plan, self.version, _, self.activity = active_journey(self.user)
        self.goal.description = "Trim a clip in CapCut"
        self.goal.save(update_fields=["description"])
        self.activity.kind = Activity.Kind.PRACTICE
        self.activity.title = "Practice one trim"
        self.activity.save(update_fields=["kind", "title"])
        self.url = f"/api/v1/goals/{self.goal.id}/journey/activities/{self.activity.id}/screenshot-feedback/"
        self.detail_url = self.url.removesuffix("screenshot-feedback/")
        image = BytesIO()
        Image.new("RGB", (32, 32), "black").save(image, "PNG")
        self.image = image.getvalue()

    def post(self, content=None, **headers):
        headers.setdefault("HTTP_X_IJE_REVIEW_CONSENT", "1")
        return self.client.post(self.url, self.image if content is None else content, content_type="image/png", **headers)

    @patch("learning.services.screenshot_feedback.review_with_openai")
    def test_feedback_and_retry_are_saved_without_images(self, review):
        review.return_value = ReviewDraft(observation="The timeline is visible.", next_action="Play the clip to check your cut.")
        self.assertTrue(self.client.get(self.detail_url).json()["activity"]["screenshot_feedback"])
        first = self.post()
        self.assertEqual(first.status_code, 201, first.data)
        self.assertEqual(first.data["attempts"][0]["observation"], review.return_value.observation)
        self.assertEqual(review.call_args.args[0][:2], b"\xff\xd8")
        second = self.post()
        self.assertEqual(second.status_code, 201)
        self.assertEqual(self.client.get(self.url).data, second.data)
        self.assertEqual(list(Submission.objects.values_list("attachments", flat=True)), [[], []])
        self.assertEqual(Feedback.objects.count(), 2)
        self.assertEqual(self.post().status_code, 201)
        self.assertEqual(self.post().status_code, 429)
        self.assertEqual(review.call_count, 3)

    @patch("learning.services.screenshot_feedback.review_with_openai")
    def test_rejects_invalid_bytes_and_no_consent_without_model_call(self, review):
        self.assertEqual(self.post(b"not an image").status_code, 400)
        self.assertEqual(self.post(HTTP_X_IJE_REVIEW_CONSENT="").status_code, 400)
        self.assertEqual(self.post(b"x" * 1_800_001).status_code, 413)
        self.assertEqual(self.client.get(self.url).data["attempts"], [])
        review.assert_not_called()

    @patch("learning.services.screenshot_feedback.review_with_openai")
    def test_another_learner_has_no_access(self, review):
        other = User.objects.create_user(email="other@example.test", password="test-only-password")
        self.client.force_authenticate(other)
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertEqual(self.post().status_code, 404)
        review.assert_not_called()

    @patch("learning.services.screenshot_feedback.review_with_openai")
    def test_failed_review_does_not_return_fake_feedback(self, review):
        review.side_effect = ValueError("invalid provider response")
        self.assertEqual(self.post().status_code, 503)
        saved = self.client.get(self.url).data
        self.assertEqual(saved["attempts"][0]["status"], "failed")
        self.assertEqual(saved["remaining"], 2)
        self.assertEqual(Feedback.objects.count(), 0)

    @override_settings(CAPCUT_PILOT_ENABLED=False)
    def test_disabled_pilot_does_not_expose_the_upload(self):
        self.assertEqual(self.client.get(self.url).status_code, 404)
        self.assertFalse(self.client.get(self.detail_url).data["activity"]["screenshot_feedback"])
