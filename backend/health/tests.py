from django.test import TestCase


class HealthCheckTests(TestCase):
    def test_health_check_returns_service_status(self):
        response = self.client.get("/api/health/")

        self.assertEqual(response.status_code, 200)
        self.assertJSONEqual(
            response.content,
            {"status": "ok", "service": "ije-api"},
        )
