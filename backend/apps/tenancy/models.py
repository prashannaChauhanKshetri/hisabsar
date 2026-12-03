"""Shops (tenants), their outlets and counter registers (plan §6, §7.2)."""

from typing import Any, ClassVar

from django.core.validators import RegexValidator
from django.db import models

from apps.core.models import BaseModel


class Tenant(BaseModel):
    """One shop business. Global table (the directory of shops), so it has no row-level policy:
    the middleware must read it to find out which tenant a request is for."""

    class Status(models.TextChoices):
        ACTIVE = "active"
        SUSPENDED = "suspended"

    slug = models.SlugField(
        unique=True,
        max_length=63,
        validators=[RegexValidator(r"^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$")],
        help_text="Subdomain: femina → femina.hisabsar.com",
    )
    name = models.CharField(max_length=120)
    legal_name = models.CharField(max_length=200, blank=True)
    pan_vat_no = models.CharField(max_length=20, blank=True)
    phone = models.CharField(max_length=20, blank=True)
    address = models.CharField(max_length=250, blank=True)
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.ACTIVE)
    settings = models.JSONField(default=dict, blank=True)
    # Storage name of the shop's logo (WebP, long side 400 px); '' = none, the initials show.
    logo = models.CharField(max_length=200, blank=True, default="", db_default="")

    def __str__(self) -> str:
        return self.slug


class TenantScopedManager(models.Manager[Any]):
    """Every query names its shop: `Outlet.objects.for_tenant(tenant)`. There is no unscoped
    `.all()` by accident; code that really needs every shop (platform admin, jobs) says so with
    `.all_tenants()`. Row-level security in PostgreSQL enforces the same rule underneath.

    Trap: `get_or_create` / `update_or_create` do not copy the `for_tenant()` filter into a new row.
    Always pass `tenant=` to them as well (RLS rejects the row otherwise)."""

    def for_tenant(self, tenant: "Tenant") -> models.QuerySet[Any]:
        return super().get_queryset().filter(tenant=tenant)

    def all_tenants(self) -> models.QuerySet[Any]:
        return super().get_queryset()


class TenantModel(BaseModel):
    """Base for every per-shop table. Its migration must add the RLS policy (apps.core.rls)."""

    tenant = models.ForeignKey(Tenant, on_delete=models.PROTECT, related_name="+")

    objects: ClassVar[TenantScopedManager] = TenantScopedManager()

    class Meta:
        abstract = True


class Outlet(TenantModel):
    """A physical shop of a tenant (one for now)."""

    name = models.CharField(max_length=120)
    address = models.CharField(max_length=250, blank=True)
    is_default = models.BooleanField(default=False)

    def __str__(self) -> str:
        return self.name


class Register(TenantModel):
    """One counter device that bills. Each register has its own bill sequence (plan §8.2)."""

    outlet = models.ForeignKey(Outlet, on_delete=models.PROTECT, related_name="registers")
    code = models.CharField(max_length=10)  # "R1", printed in bill numbers
    name = models.CharField(max_length=60)
    is_active = models.BooleanField(default=True)

    class Meta:
        constraints: ClassVar = [
            models.UniqueConstraint(
                fields=["tenant", "code"], name="register_code_unique_per_tenant"
            )
        ]

    def __str__(self) -> str:
        return self.code
