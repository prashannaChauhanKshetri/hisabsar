"""`manage.py seed_demo` — the Femina demo shop and its owner, for development and demos.

Uses the same demo login as the frontend's mock API (frontend/src/mocks/fixtures.ts), so the app
behaves the same with the mock or the real backend. Safe to run again: it updates, never duplicates.
"""

import os
from typing import Any

from django.core.management.base import BaseCommand, CommandError, CommandParser
from django.db import transaction

from apps.accounts import permission_codes
from apps.accounts.models import Membership, Role, User
from apps.catalog.models import Category, OptionValue
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Outlet, Register, Tenant

DEMO = {
    "slug": "femina",
    "name": "Femina",
    "owner_email": "owner@femina.test",
    "owner_name": "Sunita Thapa",  # fictional demo person
    "password": "femina-demo-2083",
}

# What a small clothing shop starts with, so "Add product" has sizes and colours to pick from.
SIZES = ["S", "M", "L", "XL", "XXL", "Free size"]
COLOURS = [
    ("Black", "#1F1F1F"),
    ("White", "#F4F2EE"),
    ("Maroon", "#7A1F2B"),
    ("Navy", "#1F2A44"),
    ("Pink", "#E58FA8"),
    ("Green", "#2E6B4F"),
]
# (name, Nepali name). Femina sells kurtha only: Indian, Pakistani, Pathani and the like (owner,
# 2026-12-08; no saree, no leggings); the order here is the order of the category chips on Sell.
CATEGORIES = [
    ("Indian Kurtha", "भारतीय कुर्था"),
    ("Pakistani Kurtha", "पाकिस्तानी कुर्था"),
    ("Pathani Kurtha", "पठानी कुर्था"),
]


class Command(BaseCommand):
    help = "Create or update the demo shop (Femina) with its owner. Never for production."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("--slug", default=DEMO["slug"])
        parser.add_argument("--name", default=DEMO["name"])
        parser.add_argument("--owner-email", default=DEMO["owner_email"])
        parser.add_argument("--owner-name", default=DEMO["owner_name"])
        parser.add_argument("--password", default=DEMO["password"])

    def handle(self, *args: Any, **options: Any) -> None:
        if os.environ.get("DJANGO_SETTINGS_MODULE", "").endswith(".prod"):
            raise CommandError("seed_demo creates a known password: refusing to run in production.")

        with transaction.atomic():
            tenant, _ = Tenant.objects.update_or_create(
                slug=options["slug"], defaults={"name": options["name"]}
            )
            # Per-shop tables are under row-level security, even for the owner role (FORCE).
            with tenant_context(tenant):
                outlet = Outlet.objects.for_tenant(tenant).filter(is_default=True).first()
                if outlet is None:
                    outlet = Outlet.objects.create(tenant=tenant, name="Main shop", is_default=True)
                # tenant= on every *_or_create: they do not copy the for_tenant() filter into a
                # new row (row-level security refuses such rows, which is how this was caught).
                # Two counters, so two devices selling at once can be tried (and tested).
                for code, name in (("R1", "Counter 1"), ("R2", "Counter 2")):
                    Register.objects.for_tenant(tenant).get_or_create(
                        tenant=tenant, code=code, defaults={"outlet": outlet, "name": name}
                    )
                role, _ = Role.objects.for_tenant(tenant).update_or_create(
                    tenant=tenant,
                    name="Owner",
                    defaults={"is_system": True, "permissions": list(permission_codes.OWNER)},
                )
                email = options["owner_email"].lower()
                user = User.objects.filter(email=email).first()
                if user is None:
                    user = User.objects.create_user(
                        email, options["password"], full_name=options["owner_name"]
                    )
                Membership.objects.for_tenant(tenant).update_or_create(
                    tenant=tenant, user=user, defaults={"role": role, "is_active": True}
                )
                options_qs = OptionValue.objects.for_tenant(tenant)
                for order, size in enumerate(SIZES):
                    options_qs.get_or_create(
                        tenant=tenant, kind="size", value=size, defaults={"sort_order": order}
                    )
                for order, (colour, hex_colour) in enumerate(COLOURS):
                    options_qs.get_or_create(
                        tenant=tenant,
                        kind="colour",
                        value=colour,
                        defaults={"hex": hex_colour, "sort_order": order},
                    )
                for order, (name, name_ne) in enumerate(CATEGORIES):
                    Category.objects.for_tenant(tenant).update_or_create(
                        tenant=tenant,
                        name=name,
                        defaults={"name_ne": name_ne, "sort_order": order},
                    )

        self.stdout.write(
            self.style.SUCCESS(
                f"Shop '{tenant.slug}' ready: http://{tenant.slug}.localhost:5173 — owner {email}"
            )
        )
