from django.conf import settings
from rest_framework import generics, permissions, status
from rest_framework.exceptions import APIException, PermissionDenied, ValidationError
from rest_framework.response import Response
from rest_framework.views import APIView
from rest_framework_simplejwt.tokens import RefreshToken

from .google_auth import (
    GoogleAuthenticationConfigurationError,
    GoogleAuthenticationError,
    authenticate_google_user,
    verify_google_credential,
)
from .serializers import (
    GoogleAuthenticationSerializer,
    RegistrationSerializer,
    UserSerializer,
)


class RegistrationView(generics.CreateAPIView):
    permission_classes = (permissions.AllowAny,)
    serializer_class = RegistrationSerializer


class CurrentUserView(generics.RetrieveUpdateAPIView):
    serializer_class = UserSerializer

    def get_object(self):
        return self.request.user


class GoogleAuthenticationApiError(APIException):
    status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    default_code = "google_authentication_unavailable"

    def __init__(self, message):
        super().__init__(
            {
                "code": "google_authentication_not_configured",
                "detail": message,
            }
        )


class GoogleAuthenticationView(APIView):
    permission_classes = (permissions.AllowAny,)

    def post(self, request):
        if settings.PILOT_ACCESS_REQUIRED:
            raise PermissionDenied("Use email and your invite code to join the pilot.")
        serializer = GoogleAuthenticationSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        try:
            claims = verify_google_credential(serializer.validated_data["credential"])
            user, created = authenticate_google_user(claims)
        except GoogleAuthenticationConfigurationError as error:
            raise GoogleAuthenticationApiError(
                "Google authentication is not configured."
            ) from error
        except GoogleAuthenticationError as error:
            raise ValidationError({"credential": [str(error)]}) from error

        refresh = RefreshToken.for_user(user)
        return Response(
            {
                "access": str(refresh.access_token),
                "refresh": str(refresh),
                "user": UserSerializer(user).data,
            },
            status=status.HTTP_201_CREATED if created else status.HTTP_200_OK,
        )
