"""People, roles and memberships. A User is global (one person can work for several shops); a
Membership gives that person one Role in one shop."""

from collections.abc import Iterator
from typing import Any, ClassVar

from django.conf import settings
from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.contrib.postgres.fields import ArrayField
from django.core.exceptions import ValidationError
from django.db import models
from django.utils.crypto import salted_hmac

from apps.core.models import BaseModel
from apps.tenancy.models import TenantModel

from . import permission_codes


class UserManager(BaseUserManager["User"]):
    def create_user(self, email: str, password: str | None, **fields: Any) -> "User":
        if not email:
            raise ValueError("email is required")
        user = self.model(email=self.normalize_email(email).lower(), **fields)
        user.set_password(password)  # Argon2id (settings.PASSWORD_HASHERS)
        user.save(using=self._db)
        return user


class User(BaseModel, AbstractBaseUser):
    # Stored lower-case, so "Owner@Femina.test" and "owner@femina.test" are one account.
    email = models.EmailField(unique=True)
    full_name = models.CharField(max_length=150)
    phone = models.CharField(max_length=20, blank=True)
    is_active = models.BooleanField(default=True)
    # Hisabsar staff (platform admin, plan §10.1), outside every shop. Not a shop role.
    is_platform_admin = models.BooleanField(default=False)
    # Raised by "Log out all devices" (plan §10.2). It is part of the check every session carries,
    # so raising it ends every session of this person at once, wherever it is.
    session_generation = models.PositiveIntegerField(default=0, db_default=0)

    USERNAME_FIELD = "email"
    EMAIL_FIELD = "email"
    REQUIRED_FIELDS: ClassVar[list[str]] = ["full_name"]

    objects = UserManager()

    def __str__(self) -> str:
        return self.email

    # Django keeps a hash of the password in each session and ends the session when it no longer
    # matches, so a new password logs out every device. The generation is added to it, so that
    # "Log out all devices" can do the same without a new password. At generation 0 the hash is
    # exactly Django's own, so sessions made before this field existed still match.
    def get_session_auth_hash(self) -> str:
        return self._session_hash(secret=None)

    def get_session_auth_fallback_hash(self) -> Iterator[str]:
        for secret in settings.SECRET_KEY_FALLBACKS:
            yield self._session_hash(secret=secret)

    def _session_hash(self, *, secret: str | bytes | None) -> str:
        value = self.password
        if self.session_generation:
            value = f"{value}:{self.session_generation}"
        return salted_hmac(
            "django.contrib.auth.models.AbstractBaseUser.get_session_auth_hash",
            value,
            secret=secret,
            algorithm="sha256",
        ).hexdigest()


class Role(TenantModel):
    """A named set of permission codes, per shop (plan §10.1). Only "Owner" exists for now."""

    name = models.CharField(max_length=60)
    is_system = models.BooleanField(default=False, help_text="Created by Hisabsar; not deletable")
    permissions = ArrayField(models.CharField(max_length=40), default=list, blank=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["tenant", "name"], name="role_name_unique_per_tenant")
        ]

    def clean(self) -> None:
        unknown = sorted(set(self.permissions) - set(permission_codes.ALL))
        if unknown:
            raise ValidationError(
                {"permissions": f"Unknown permission codes: {', '.join(unknown)}"}
            )

    def __str__(self) -> str:
        return self.name


class Membership(TenantModel):
    """A person's access to one shop, with one role. No membership in this shop → cannot log in."""

    user = models.ForeignKey(User, on_delete=models.PROTECT, related_name="memberships")
    role = models.ForeignKey(Role, on_delete=models.PROTECT, related_name="memberships")
    is_active = models.BooleanField(default=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(fields=["tenant", "user"], name="one_membership_per_shop")
        ]

    def __str__(self) -> str:
        return f"{self.user} in {self.tenant}"
