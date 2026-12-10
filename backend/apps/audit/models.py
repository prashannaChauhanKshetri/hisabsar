"""Append-only audit log (plan §10.2): who did what, when, from where. Never updated or deleted:
the migration takes UPDATE and DELETE away from the app's database role."""

from django.conf import settings
from django.db import models

from apps.tenancy.models import TenantModel


class AuditLog(TenantModel):
    class Action(models.TextChoices):
        LOGIN = "login"
        LOGOUT = "logout"
        LOGOUT_EVERYWHERE = "logout.everywhere"
        PRICE_CHANGED = "price.changed"
        SHOP_UPDATED = "shop.updated"
        SHOP_LOGO_CHANGED = "shop.logo_changed"
        SHOP_LOGO_REMOVED = "shop.logo_removed"
        CATALOG_SETTINGS_UPDATED = "catalog.settings_updated"
        SALE_CANCELLED = "sale.cancelled"
        SALE_RETURNED = "sale.returned"
        DAY_CLOSED = "cash.day_closed"
        PRODUCTS_IMPORTED = "products.imported"
        REPORT_DOWNLOADED = "report.downloaded"

    actor = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    action = models.CharField(max_length=40, choices=Action.choices)
    object_type = models.CharField(max_length=60, blank=True)
    object_id = models.CharField(max_length=64, blank=True)
    data = models.JSONField(default=dict, blank=True)
    ip = models.GenericIPAddressField(null=True, blank=True)
    user_agent = models.CharField(max_length=300, blank=True)

    def __str__(self) -> str:
        return f"{self.action} by {self.actor_id} at {self.created_at:%Y-%m-%d %H:%M}"
