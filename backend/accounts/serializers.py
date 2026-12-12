from hashlib import sha256

from django.conf import settings
from django.contrib.auth import password_validation
from django.db import transaction
from django.utils import timezone
from rest_framework import serializers

from .models import PilotInvite, User
from .pilot_privacy import PILOT_TERMS_VERSION


class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "email", "first_name", "last_name", "date_joined")
        read_only_fields = ("id", "email", "date_joined")


class RegistrationSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, trim_whitespace=False)

    invite_code = serializers.CharField(required=False, write_only=True, max_length=100)
    pilot_terms_version = serializers.CharField(required=False, write_only=True, max_length=32)
    pilot_age_confirmed = serializers.BooleanField(required=False, write_only=True)

    class Meta:
        model = User
        fields = ("id", "email", "password", "first_name", "last_name", "invite_code",
                  "pilot_terms_version", "pilot_age_confirmed")
        read_only_fields = ("id",)

    def validate_password(self, value):
        user = User(
            email=self.initial_data.get("email", ""),
            first_name=self.initial_data.get("first_name", ""),
            last_name=self.initial_data.get("last_name", ""),
        )
        password_validation.validate_password(value, user=user)
        return value

    def create(self, validated_data):
        code = validated_data.pop("invite_code", "")
        terms = validated_data.pop("pilot_terms_version", "")
        age_confirmed = validated_data.pop("pilot_age_confirmed", False)
        if not settings.PILOT_ACCESS_REQUIRED:
            return User.objects.create_user(**validated_data)
        if not code:
            raise serializers.ValidationError({"invite_code": ["Enter your pilot invite code."]})
        if terms != PILOT_TERMS_VERSION or not age_confirmed:
            raise serializers.ValidationError({"detail": "Confirm you are 18 or older and accept the current pilot terms."})
        digest = sha256(code.encode()).hexdigest()
        # Lock the five issued codes; account creation and claim succeed or roll back together.
        with transaction.atomic():
            invite = PilotInvite.objects.select_for_update().filter(
                pk=digest, enabled=True, learner__isnull=True,
            ).first()
            if invite is None:
                raise serializers.ValidationError({"invite_code": ["This invite code is invalid or already used."]})
            user = User.objects.create_user(**validated_data)
            if not PilotInvite.objects.filter(pk=digest, enabled=True, learner__isnull=True).update(
                learner=user, terms_version=terms, terms_accepted_at=timezone.now(),
            ):
                raise serializers.ValidationError({"invite_code": ["This invite code was already used."]})
            return user


class GoogleAuthenticationSerializer(serializers.Serializer):
    credential = serializers.CharField(min_length=20, max_length=5000, trim_whitespace=True)
