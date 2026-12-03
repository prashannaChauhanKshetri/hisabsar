"""Shapes on the wire. camelCase field names match the frontend contract (frontend/openapi.yaml)."""

from typing import Any

from django.core.files.storage import default_storage
from rest_framework import serializers


class LoginSerializer(serializers.Serializer[Any]):
    email = serializers.EmailField(max_length=254)
    password = serializers.CharField(max_length=256, trim_whitespace=False)


class UserSerializer(serializers.Serializer[Any]):
    id = serializers.UUIDField()
    fullName = serializers.CharField(source="full_name")  # camelCase: the wire name
    email = serializers.EmailField()


class TenantSerializer(serializers.Serializer[Any]):
    slug = serializers.CharField()
    name = serializers.CharField()
    logoUrl = serializers.SerializerMethodField()

    def get_logoUrl(self, tenant: Any) -> str | None:  # camelCase is the wire name
        return str(default_storage.url(tenant.logo)) if tenant.logo else None


class SessionSerializer(serializers.Serializer[Any]):
    """Who is logged in, to which shop, and what they may do (the UI checks codes, ADR 0007)."""

    user = UserSerializer()
    tenant = TenantSerializer()
    permissions = serializers.ListField(child=serializers.CharField())
