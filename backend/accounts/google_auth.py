from django.conf import settings
from django.db import transaction

from .models import User


class GoogleAuthenticationError(Exception):
    pass


class GoogleAuthenticationConfigurationError(Exception):
    pass


def verify_google_credential(credential):
    if not settings.GOOGLE_OAUTH_CLIENT_ID:
        raise GoogleAuthenticationConfigurationError(
            "Google authentication is not configured."
        )

    from google.auth.transport import requests as google_requests
    from google.oauth2 import id_token

    try:
        claims = id_token.verify_oauth2_token(
            credential,
            google_requests.Request(),
            settings.GOOGLE_OAUTH_CLIENT_ID,
        )
    except ValueError as error:
        raise GoogleAuthenticationError("The Google credential is invalid.") from error

    required = ("sub", "email")
    if not all(claims.get(field) for field in required) or not claims.get(
        "email_verified"
    ):
        raise GoogleAuthenticationError("Google did not verify this account.")
    return claims


def _google_is_authoritative(claims):
    email = claims["email"].lower()
    return email.endswith("@gmail.com") or bool(claims.get("hd"))


@transaction.atomic
def authenticate_google_user(claims):
    subject = claims["sub"]
    email = claims["email"].lower()
    user = User.objects.filter(google_sub=subject).first()
    if user:
        return user, False

    user = User.objects.filter(email=email).first()
    if user:
        if user.google_sub and user.google_sub != subject:
            raise GoogleAuthenticationError(
                "This email is linked to a different Google account."
            )
        if not _google_is_authoritative(claims):
            raise GoogleAuthenticationError(
                "Sign in with your password before linking this Google account."
            )
        user.google_sub = subject
        update_fields = ["google_sub"]
        if not user.first_name and claims.get("given_name"):
            user.first_name = claims["given_name"][:150]
            update_fields.append("first_name")
        if not user.last_name and claims.get("family_name"):
            user.last_name = claims["family_name"][:150]
            update_fields.append("last_name")
        user.save(update_fields=update_fields)
        return user, False

    user = User(
        email=email,
        google_sub=subject,
        first_name=claims.get("given_name", "")[:150],
        last_name=claims.get("family_name", "")[:150],
    )
    user.set_unusable_password()
    user.save()
    return user, True
