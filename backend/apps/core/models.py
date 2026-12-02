"""Base model for every Hisabsar table (plan §7.1)."""

from django.conf import settings
from django.db import models
from uuid_utils.compat import uuid7


class BaseModel(models.Model):
    """UUIDv7 primary key, timestamps, and who created the row.

    UUIDv7 keys are time-ordered (index-friendly, like auto-increment) and can be created on a
    counter device while offline without colliding with any other device (plan §8.1).
    """

    id = models.UUIDField(primary_key=True, default=uuid7, editable=False)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,  # rows created by the system (seeds, jobs) have no user
        blank=True,
        on_delete=models.PROTECT,  # never lose who created a record
        related_name="+",
        editable=False,
    )

    class Meta:
        abstract = True
