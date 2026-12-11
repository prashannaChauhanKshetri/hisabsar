"""`manage.py create_shop` — a real shop and its owner, on the production server (Phase 0c).

The owner's password is made here, printed once and stored nowhere else (only its hash, in the
database). The owner changes it after the first sign-in. Refuses an existing shop or email, so a
typo cannot hand someone else's shop a new owner.
"""

import secrets
from typing import Any

from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError, CommandParser
from django.core.validators import validate_email

from apps.accounts.models import User
from apps.accounts.services import set_up_shop
from apps.tenancy.hosts import RESERVED, tenant_slug_from_host
from apps.tenancy.models import Tenant

# No 0/o, 1/l/i: easy to read off a screen and type on a phone.
ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789"


def new_password() -> str:
    """Like `k7mq-4hxt-9wpz`: 12 random characters (about 59 bits), in groups of four."""
    chars = "".join(secrets.choice(ALPHABET) for _ in range(12))
    return "-".join(chars[i : i + 4] for i in range(0, 12, 4))


class Command(BaseCommand):
    help = "Create a new shop with its owner, and print the owner's first password once."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument(
            "--slug", required=True, help="the subdomain: femina → femina.hisabsar.com"
        )
        parser.add_argument("--name", required=True, help="the shop's name, as on bills")
        parser.add_argument("--owner-email", required=True, help="the owner's login")
        parser.add_argument("--owner-name", required=True)
        parser.add_argument(
            "--starter",
            action="store_true",
            help="add the starter sizes, colours and kurtha categories",
        )

    def handle(self, *args: Any, **options: Any) -> None:
        slug = options["slug"].strip().lower()
        email = options["owner_email"].strip().lower()
        if slug in RESERVED or tenant_slug_from_host(f"{slug}.hisabsar.com") != slug:
            raise CommandError(f"'{slug}' cannot be a shop address.")
        try:
            validate_email(email)
        except ValidationError as error:
            raise CommandError(f"'{email}' is not an email address.") from error
        if Tenant.objects.filter(slug=slug).exists():
            raise CommandError(f"A shop '{slug}' already exists; nothing was changed.")
        if User.objects.filter(email=email).exists():
            raise CommandError(f"{email} already has a login; nothing was changed.")

        password = new_password()
        tenant = set_up_shop(
            slug=slug,
            name=options["name"].strip(),
            owner_email=email,
            owner_name=options["owner_name"].strip(),
            password=password,
            starter=options["starter"],
        )
        self.stdout.write(self.style.SUCCESS(f"Shop '{tenant.slug}' created."))
        self.stdout.write(f"  Address:  https://{tenant.slug}.hisabsar.com")
        self.stdout.write(f"  Login:    {email}")
        self.stdout.write(f"  Password: {password}")
        self.stdout.write(
            "Shown only this once. Give it to the owner, who changes it after signing in."
        )
