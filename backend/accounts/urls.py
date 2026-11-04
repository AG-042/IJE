from django.urls import path
from rest_framework_simplejwt.views import TokenObtainPairView, TokenRefreshView

from .views import CurrentUserView, GoogleAuthenticationView, RegistrationView


app_name = "accounts"

urlpatterns = [
    path("auth/register/", RegistrationView.as_view(), name="register"),
    path("auth/token/", TokenObtainPairView.as_view(), name="token"),
    path("auth/token/refresh/", TokenRefreshView.as_view(), name="token-refresh"),
    path("auth/google/", GoogleAuthenticationView.as_view(), name="google-auth"),
    path("me/", CurrentUserView.as_view(), name="me"),
]
