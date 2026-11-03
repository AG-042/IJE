from rest_framework import status
from rest_framework.test import APITestCase

from .models import User


class AuthenticationApiTests(APITestCase):
    password = "Correct-Horse-Battery-Staple-42!"

    def setUp(self):
        self.user = User.objects.create_user(
            email="learner-one@example.com",
            password=self.password,
            first_name="Learner",
            last_name="One",
        )
        self.other_user = User.objects.create_user(
            email="learner-two@example.com",
            password=self.password,
            first_name="Learner",
            last_name="Two",
        )

    def get_access_token(self, email=None):
        response = self.client.post(
            "/api/v1/auth/token/",
            {"email": email or self.user.email, "password": self.password},
            format="json",
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        return response.data["access"]

    def test_signed_in_user_only_receives_their_own_account(self):
        token = self.get_access_token()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

        response = self.client.get("/api/v1/me/")

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["id"], str(self.user.id))
        self.assertEqual(response.data["email"], self.user.email)
        self.assertNotEqual(response.data["id"], str(self.other_user.id))
        self.assertNotIn("password", response.data)

    def test_protected_endpoint_requires_authentication_with_error_envelope(self):
        response = self.client.get("/api/v1/me/")

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(set(response.data), {"error"})
        self.assertEqual(response.data["error"]["code"], "not_authenticated")
        self.assertIn("message", response.data["error"])
        self.assertIn("details", response.data["error"])

    def test_invalid_registration_uses_validation_error_envelope(self):
        response = self.client.post(
            "/api/v1/auth/register/",
            {"email": "not-an-email", "password": "short"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data["error"]["code"], "validation_error")
        self.assertIn("email", response.data["error"]["details"])
        self.assertIn("password", response.data["error"]["details"])

    def test_invalid_credentials_use_the_same_error_envelope(self):
        response = self.client.post(
            "/api/v1/auth/token/",
            {"email": self.user.email, "password": "wrong-password"},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(set(response.data), {"error"})
        self.assertEqual(response.data["error"]["code"], "not_authenticated")
        self.assertIn("details", response.data["error"])

    def test_registration_creates_an_account_without_returning_password(self):
        response = self.client.post(
            "/api/v1/auth/register/",
            {
                "email": "new-learner@example.com",
                "password": self.password,
                "first_name": "New",
                "last_name": "Learner",
            },
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertNotIn("password", response.data)
        self.assertTrue(User.objects.filter(email="new-learner@example.com").exists())

    def test_current_user_can_update_only_editable_profile_fields(self):
        token = self.get_access_token()
        self.client.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")

        response = self.client.patch(
            "/api/v1/me/",
            {"first_name": "Updated", "email": self.other_user.email},
            format="json",
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data["first_name"], "Updated")
        self.assertEqual(response.data["email"], self.user.email)
