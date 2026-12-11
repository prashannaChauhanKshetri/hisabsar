"""`manage.py seed_demo` — the Femina demo shop and its owner, for development and demos.

Uses the same demo login as the frontend's mock API (frontend/src/mocks/fixtures.ts), so the app
behaves the same with the mock or the real backend. Safe to run again: it updates, never duplicates.
"""

import os
from typing import Any

from django.core.management.base import BaseCommand, CommandError, CommandParser

from apps.accounts.services import set_up_shop

DEMO = {
    "slug": "femina",
    "name": "Femina",
    "owner_email": "owner@femina.test",
    "owner_name": "Sunita Thapa",  # fictional demo person
    "password": "femina-demo-2083",
}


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

        tenant = set_up_shop(
            slug=options["slug"],
            name=options["name"],
            owner_email=options["owner_email"],
            owner_name=options["owner_name"],
            password=options["password"],
            starter=True,
        )
        email = options["owner_email"].lower()
        self.stdout.write(
            self.style.SUCCESS(
                f"Shop '{tenant.slug}' ready: http://{tenant.slug}.localhost:5173 — owner {email}"
            )
        )
