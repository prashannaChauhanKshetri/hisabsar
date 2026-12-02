"""People who log in. Global (not per shop): one person can belong to several shops through
memberships (added with roles in the next step)."""

from typing import Any, ClassVar

from django.contrib.auth.base_user import AbstractBaseUser, BaseUserManager
from django.db import models

from apps.core.models import BaseModel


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

    USERNAME_FIELD = "email"
    EMAIL_FIELD = "email"
    REQUIRED_FIELDS: ClassVar[list[str]] = ["full_name"]

    objects = UserManager()

    def __str__(self) -> str:
        return self.email
