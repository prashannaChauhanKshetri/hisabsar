"""`manage.py seed_sample` — fill the demo shop with three weeks of made-up trade, to try it all.

Femina sells kurtha only (owner, 2026-12-08). This adds kurtha designs in sizes and colours with
stock, three weeks of bills on Counter 1 (cash, QR, split, discounts), a closed day for each past
day (one short by NPR 50), and today: both counters open, a return, a cancelled bill and an
exchange. Today's days are left open, so closing them can be tried by hand. Two designs never sell,
so Home has slow movers to show. Two suppliers sold the shop more pieces during the month: bills
paid, part paid and on credit, one entered wrongly and cancelled, and a payment of dues. Six
customers buy, some on credit (one bill five weeks old, so overdue), one brings a piece back from a
credit bill, and some pay back in cash or by QR at the counter, one of them today.

Everything goes through the same services as the app, with the clock set back for past days, so
the figures agree everywhere. Run `seed_demo` first. Runs once: a shop that already has the sample
designs is left alone. Local only, never production.
"""

import os
import random
from collections.abc import Iterator
from contextlib import contextmanager
from datetime import date, datetime, time, timedelta
from typing import Any
from unittest import mock
from uuid import UUID

from django.core.management.base import BaseCommand, CommandError, CommandParser
from django.db import transaction
from django.utils import timezone
from uuid_utils.compat import uuid7

from apps.accounts.models import Membership, User
from apps.cashbook.models import NOTES_NPR, CashSession, Expense, WhatFor
from apps.cashbook.selectors import day_summary
from apps.cashbook.services import (
    CashStepIn,
    CloseIn,
    ExpenseIn,
    Kind,
    add_expense,
    close_day,
    push_cash,
    reverse_expense,
)
from apps.catalog.models import Category, Product, Variant
from apps.catalog.services import ProductInput, VariantInput, create_product, update_variant
from apps.core.bsdate import NEPAL, fiscal_year_of
from apps.inventory.models import StockAdjustment, StockLevel
from apps.inventory.services import AdjustmentIn, CountedIn, adjust_stock, post_count
from apps.parties.models import Customer
from apps.parties.services import ReceiveIn, create_customer, receive_payment
from apps.purchasing.models import PaymentMethod
from apps.purchasing.services import (
    PaymentIn as SupplierPaymentIn,
)
from apps.purchasing.services import (
    PurchaseIn,
    PurchaseLineIn,
    cancel_purchase,
    create_supplier,
    pay_supplier,
    post_purchase,
)
from apps.sales.models import BillSequence, Payment, Sale, SaleLine
from apps.sales.pricing import Discount, LineInput, compute_bill, half_up
from apps.sales.services import (
    ExchangeIn,
    LineIn,
    PaymentIn,
    ReturnLineIn,
    SaleIn,
    TotalsIn,
    cancel_sale,
    push_sales,
    return_items,
)
from apps.sales.shop_settings import shop_settings
from apps.tenancy.context import tenant_context
from apps.tenancy.models import Register, Tenant

# (code, name, Nepali name, category, fabric, price, sizes, colours). Sizes and colours are the
# ones seed_demo creates.
DESIGNS: list[tuple[str, str, str, str, str, int, list[str], list[str]]] = [
    (
        "IK-101",
        "Chikankari cotton kurtha set",
        "चिकनकारी सुती कुर्था सेट",
        "Indian Kurtha",
        "Cotton",
        2450,
        ["S", "M", "L", "XL"],
        ["White", "Pink"],
    ),
    (
        "IK-102",
        "Anarkali kurtha with dupatta",
        "दुपट्टासहित अनारकली कुर्था",
        "Indian Kurtha",
        "Georgette",
        4850,
        ["M", "L", "XL"],
        ["Maroon", "Navy"],
    ),
    (
        "IK-103",
        "Rayon straight kurtha",
        "रेयन सिधा कुर्था",
        "Indian Kurtha",
        "Rayon",
        1650,
        ["S", "M", "L", "XL", "XXL"],
        ["Black", "Green", "Pink"],
    ),
    (
        "IK-104",
        "Block print cotton kurtha",
        "ब्लक प्रिन्ट सुती कुर्था",
        "Indian Kurtha",
        "Cotton",
        1850,
        ["M", "L", "XL"],
        ["Navy", "White"],
    ),
    (
        "IK-105",
        "Embroidered georgette kurtha set",
        "बुट्टेदार जर्जेट कुर्था सेट",
        "Indian Kurtha",
        "Georgette",
        5450,
        ["M", "L", "XL"],
        ["Maroon", "Green"],
    ),
    (
        "IK-106",
        "Silk festive kurtha set",
        "रेशमी चाडपर्व कुर्था सेट",
        "Indian Kurtha",
        "Silk",
        7850,
        ["M", "L"],
        ["Maroon"],
    ),
    (
        "IK-107",
        "Daily wear cotton kurtha",
        "दैनिक सुती कुर्था",
        "Indian Kurtha",
        "Cotton",
        1250,
        ["Free size"],
        ["Black", "White", "Pink", "Green"],
    ),
    (
        "PK-201",
        "Lawn three-piece suit",
        "लन थ्री-पिस सुट",
        "Pakistani Kurtha",
        "Lawn",
        3950,
        ["M", "L", "XL"],
        ["White", "Pink"],
    ),
    (
        "PK-202",
        "Embroidered chiffon suit",
        "बुट्टेदार सिफन सुट",
        "Pakistani Kurtha",
        "Chiffon",
        6850,
        ["M", "L", "XL"],
        ["Black", "Maroon"],
    ),
    (
        "PK-203",
        "Linen kurtha with trousers",
        "सुरुवालसहित लिनेन कुर्था",
        "Pakistani Kurtha",
        "Linen",
        3250,
        ["S", "M", "L"],
        ["Navy", "Green"],
    ),
    (
        "PK-204",
        "Party wear sharara set",
        "पार्टी शरारा सेट",
        "Pakistani Kurtha",
        "Net",
        8950,
        ["M", "L"],
        ["Maroon", "Black"],
    ),
    (
        "PK-205",
        "Printed cotton suit",
        "छापिएको सुती सुट",
        "Pakistani Kurtha",
        "Cotton",
        2850,
        ["M", "L", "XL", "XXL"],
        ["Pink", "Navy"],
    ),
    (
        "PT-301",
        "Pathani kurtha with salwar",
        "सलवारसहित पठानी कुर्था",
        "Pathani Kurtha",
        "Cotton",
        2650,
        ["M", "L", "XL"],
        ["White", "Black", "Navy"],
    ),
    (
        "PT-302",
        "Short pathani kurtha",
        "छोटो पठानी कुर्था",
        "Pathani Kurtha",
        "Linen",
        2250,
        ["S", "M", "L"],
        ["Green", "Maroon"],
    ),
]
PAST_DAYS = 21  # a whole BS month on Home
CATALOG_DAYS = 45  # designs older than 30 days can be slow movers
# Never sold, so Home lists them as slow movers.
UNSOLD = {"PK-204", "PT-302"}
FLOAT_NPR = 3000
SHORT_DAY = 3  # days ago: the count was NPR 50 short
DAMAGED_DAY = 12  # days ago: a stained piece taken out of stock
COUNT_DAY = 6  # days ago: the Pathani shelf counted before opening
# (name, phone, address, PAN)
SUPPLIERS = [
    ("Surat Kapada Bhandar", "9858021234", "Dhamboji, Nepalgunj", "301234567"),
    ("Kathmandu Kurtha Wholesale", "014256789", "Newroad, Kathmandu", "609876543"),
]
# days ago: (supplier, bill no., design, pieces per size and colour, paid: "all" / "part" / "none")
PURCHASES = {
    18: (0, "SK-2231", "IK-101", 4, "all"),
    10: (1, "KKW-0488", "PT-301", 3, "none"),
    7: (0, "SK-2290", "IK-103", 5, "part"),
    5: (1, "KKW-0501", "IK-102", 2, "none"),  # entered wrongly, cancelled, entered again
}
PAID_DUES_DAY = 2  # days ago: part of what is owed to Kathmandu paid by bank
# Expenses paid outside the drawer (2F): days ago, amount, paid from, what for, note, and why it
# was reversed (one was typed wrongly).
OUTSIDE_EXPENSES = (
    (20, 18_000, Expense.PaidFrom.BANK, WhatFor.RENT, "Shop rent", ""),
    (15, 2_340, Expense.PaidFrom.QR, WhatFor.ELECTRICITY, "NEA bill", ""),
    (7, 900, Expense.PaidFrom.OWNER, WhatFor.STAFF, "Helper's wages", "Typed 900 for 9,000"),
    (7, 9_000, Expense.PaidFrom.OWNER, WhatFor.STAFF, "Helper's wages", ""),
)
# Made-up customers (2D): (name, phone, address)
CUSTOMERS = [
    ("Sita Sharma", "9801234501", "Dhamboji, Nepalgunj"),
    ("Gita Thapa", "9801234502", "Birendranagar Chowk, Nepalgunj"),
    ("Kamala Khatri", "9801234503", "Kohalpur"),
    ("Anita Chaudhary", "9801234504", "Bageshwori, Nepalgunj"),
    ("Shabana Ansari", "9801234505", "Gharbaritol, Nepalgunj"),
    ("Rekha Tharu", "9801234506", ""),
]
OVERDUE_DAYS_AGO = 35  # Kamala's bill: past the shop's 30 days, so overdue (Q13)
# days ago: (customer, paid now in cash); the rest of the bill on credit
CREDIT_BILLS = {18: (0, 1000), 14: (1, 0), 10: (3, 0), 7: (4, 500)}
NAMED_BILLS = {16: 5, 11: 5}  # days ago: a customer named on a bill paid in full
RETURN_FROM_CREDIT_DAY = 5  # days ago: Sita brings one piece back from her credit bill
# days ago: (customer, amount, method); 0 is today
PAID_BACK = {9: (3, None, PaymentMethod.QR), 3: (4, 1000, PaymentMethod.CASH)}
PAID_TODAY = (1, 1500)  # Gita pays part of what she owes, in cash


class Command(BaseCommand):
    help = "Add kurtha designs, stock, three weeks of bills and days to the demo shop. Local only."

    def add_arguments(self, parser: CommandParser) -> None:
        parser.add_argument("--slug", default="femina")

    def handle(self, *args: Any, **options: Any) -> None:
        if os.environ.get("DJANGO_SETTINGS_MODULE", "").endswith(".prod"):
            raise CommandError("seed_sample makes up bills: refusing to run in production.")
        tenant = Tenant.objects.filter(slug=options["slug"]).first()
        if tenant is None:
            raise CommandError(f"No shop '{options['slug']}': run make seed first.")
        with transaction.atomic(), tenant_context(tenant):
            if Product.objects.for_tenant(tenant).filter(code=DESIGNS[0][0]).exists():
                self.stdout.write("The sample is already there; nothing added.")
                return
            Sample(tenant, self.stdout.write).run()
        self.stdout.write(self.style.SUCCESS(f"Sample trade added to '{tenant.slug}'."))


@contextmanager
def clock(at: datetime) -> Iterator[None]:
    """The server's clock reads `at`, so a past day's rows are stamped on that day."""
    with mock.patch("django.utils.timezone.now", return_value=at):
        yield


class Sample:
    def __init__(self, tenant: Tenant, say: Any) -> None:
        self.tenant = tenant
        self.say = say
        self.rng = random.Random(2083)  # noqa: S311 - made-up data, the same every time
        membership = (
            Membership.objects.for_tenant(tenant)
            .select_related("user")
            .filter(role__name="Owner")
            .first()
        )
        if membership is None:
            raise CommandError("The shop has no owner: run make seed first.")
        self.user: User = membership.user
        registers = Register.objects.for_tenant(tenant).order_by("code")
        self.r1, self.r2 = registers.get(code="R1"), registers.get(code="R2")
        self.settings = shop_settings(tenant)
        self.stock: dict[UUID, int] = {}
        self.variants: list[Variant] = []
        self.customers: list[Customer] = []
        self.credit_bills: dict[int, Sale] = {}  # days ago: the bill

    def run(self) -> None:
        now = timezone.now().astimezone(NEPAL)
        today = now.date()
        self.catalog(at(today - timedelta(days=CATALOG_DAYS), 9, 0))
        self.suppliers(at(today - timedelta(days=CATALOG_DAYS), 9, 5))
        self.add_customers(at(today - timedelta(days=CATALOG_DAYS), 9, 10))
        self.overdue_day(today - timedelta(days=OVERDUE_DAYS_AGO))
        for days_ago in range(PAST_DAYS, 0, -1):
            self.past_day(today - timedelta(days=days_ago), days_ago)
        self.today(now)

    # --- designs and stock ---

    def catalog(self, when: datetime) -> None:
        categories = {c.name: c for c in Category.objects.for_tenant(self.tenant)}
        with clock(when):
            for code, name, name_ne, category, fabric, price, sizes, colours in DESIGNS:
                cost = round(price * 0.58, -1)
                product = create_product(
                    tenant=self.tenant,
                    user=self.user,
                    data=ProductInput(
                        name=name,
                        name_ne=name_ne,
                        code=code,
                        category=categories.get(category),
                        fabric=fabric,
                        variants=[
                            VariantInput(
                                size=size,
                                colour=colour,
                                price_npr=price,
                                cost_npr=int(cost),
                                opening_qty=self.rng.randint(5, 10),
                            )
                            for size in sizes
                            for colour in colours
                        ],
                    ),
                )
                for variant in Variant.objects.for_tenant(self.tenant).filter(product=product):
                    update_variant(
                        tenant=self.tenant, user=self.user, variant=variant, low_stock_level=2
                    )
                    self.variants.append(variant)
        self.stock = dict(
            StockLevel.objects.for_tenant(self.tenant).values_list("variant_id", "on_hand")
        )
        # One design gets a new price during the week, so the price history has a line.
        festive = next(v for v in self.variants if v.product.code == "IK-106")
        with clock(when + timedelta(minutes=30)):
            update_variant(
                tenant=self.tenant,
                user=self.user,
                variant=festive,
                price_npr=7450,
                price_reason="Festival offer",
            )
        festive.refresh_from_db()
        self.say(f"  {len(DESIGNS)} designs, {len(self.variants)} sizes and colours")

    # --- days ---

    def past_day(self, day: date, days_ago: int) -> None:
        if days_ago in PURCHASES:
            self.buy(day, *PURCHASES[days_ago], wrong_first=days_ago == 5)
        if days_ago == PAID_DUES_DAY:
            self.pay_dues(at(day, 18, 30))
        if days_ago == COUNT_DAY:
            self.count_shelf(at(day, 9, 40), "PT-301", "Pathani shelf")
        session = self.open_day(self.r1, at(day, 10, 0))
        if days_ago == DAMAGED_DAY:
            self.correct(at(day, 10, 15), "IK-103", -1, "Stain on the front")
        self.cash(session, "EXPENSE", 120, "Tea", at(day, 15, 10), WhatFor.TEA)
        if days_ago == 9:
            self.cash(session, "EXPENSE", 250, "Thread and needles", at(day, 12, 30))
        if days_ago == 6:
            self.cash(
                session, "EXPENSE", 400, "Rickshaw to the tailor", at(day, 16, 0), "TRANSPORT"
            )
        for n, (ago, amount, paid_from, what_for, note, why) in enumerate(OUTSIDE_EXPENSES):
            if ago == days_ago:
                self.expense(at(day, 19, n), amount, paid_from, what_for, note, why)
        if days_ago == 4:
            self.cash(session, "CASH_OUT", 1500, "Paid the tailor", at(day, 17, 0))
        bills = self.rng.randint(5, 8)
        # Busiest in the late afternoon, as in most clothing shops: more bills around 17:00.
        minutes = sorted(int(self.rng.triangular(30, 9 * 60 + 30, 7 * 60)) for _ in range(bills))
        for minute in minutes:
            self.sell(self.r1, at(day, 10, 0) + timedelta(minutes=minute))
        self.customers_on(day, days_ago)
        self.close(session, at(day, 20, 0), short=50 if days_ago == SHORT_DAY else 0)
        self.say(f"  {day}: {bills} bills, day closed")

    # --- stock corrections and counts (2B) ---

    def correct(self, when: datetime, code: str, qty: int, note: str) -> None:
        """A damaged piece of `code` taken out of stock."""
        variant = next(
            v for v in self.variants if v.product.code == code and self.stock.get(v.pk, 0) > 0
        )
        with clock(when):
            adjust_stock(
                tenant=self.tenant,
                user=self.user,
                data=AdjustmentIn(
                    UUID(str(uuid7())), variant, qty, StockAdjustment.Reason.DAMAGED, note
                ),
            )
        self.stock[variant.pk] += qty

    def count_shelf(self, when: datetime, code: str, note: str) -> None:
        """One design's shelf counted: a piece missing, and one found that was put elsewhere."""
        shelf = [v for v in self.variants if v.product.code == code]
        counted = {v.pk: self.stock.get(v.pk, 0) for v in shelf}
        counted[shelf[0].pk] = max(counted[shelf[0].pk] - 1, 0)
        counted[shelf[-1].pk] += 1
        with clock(when):
            post_count(
                tenant=self.tenant,
                user=self.user,
                client_uuid=UUID(str(uuid7())),
                note=note,
                lines=[CountedIn(v, counted[v.pk]) for v in shelf],
            )
        self.stock.update(counted)
        self.say(f"  {when.date()}: {code} shelf counted")

    # --- suppliers and purchases (2C) ---

    def suppliers(self, when: datetime) -> None:
        with clock(when):
            self.sellers = [
                create_supplier(
                    tenant=self.tenant,
                    user=self.user,
                    fields={"name": name, "phone": phone, "address": address, "pan_no": pan},
                )
                for name, phone, address, pan in SUPPLIERS
            ]

    def buy(
        self,
        day: date,
        seller: int,
        ref_no: str,
        code: str,
        each: int,
        paid: str,
        wrong_first: bool,
    ) -> None:
        """A supplier's bill for more of `code`, a little dearer than before (latest cost, Q3)."""
        shelf = [v for v in self.variants if v.product.code == code]
        lines = [
            PurchaseLineIn(v, each, int(round((v.cost_npr or 0) * 1.04, -1))) for v in shelf[:4]
        ]
        with_vat = seller == 0  # the Surat wholesaler's bills show VAT
        total = sum(
            line.qty * line.unit_cost_npr
            + (
                half_up(line.qty * line.unit_cost_npr * self.settings.vat_rate_bp, 10_000)
                if with_vat
                else 0
            )
            for line in lines
        )
        paid_npr = {"all": total, "part": total // 2 // 1000 * 1000, "none": 0}[paid]
        if wrong_first:
            wrong = [v for v in self.variants if v.product.code == "IK-101"][:2]
            with clock(at(day, 9, 20)):
                entered = post_purchase(
                    tenant=self.tenant,
                    user=self.user,
                    data=self.purchase_in(
                        seller, ref_no, day, [PurchaseLineIn(v, each, 1500) for v in wrong], 0
                    ),
                )
            with clock(at(day, 9, 25)):
                cancel_purchase(
                    tenant=self.tenant,
                    user=self.user,
                    purchase_id=entered.pk,
                    reason="Entered the wrong design",
                )
        with clock(at(day, 9, 30)):
            post_purchase(
                tenant=self.tenant,
                user=self.user,
                data=self.purchase_in(seller, ref_no, day, lines, paid_npr),
            )
        for line in lines:
            self.stock[line.variant.pk] = self.stock.get(line.variant.pk, 0) + line.qty
            line.variant.refresh_from_db()
        self.say(f"  {day}: bill {ref_no} bought, {sum(line.qty for line in lines)} pieces")

    def purchase_in(
        self, seller: int, ref_no: str, day: date, lines: list[PurchaseLineIn], paid_npr: int
    ) -> PurchaseIn:
        return PurchaseIn(
            client_uuid=UUID(str(uuid7())),
            supplier_id=self.sellers[seller].pk,
            ref_no=ref_no,
            billed_on=day,
            with_vat=seller == 0,  # the Surat wholesaler's bills show VAT
            lines=lines,
            paid_npr=paid_npr,
            paid_by=PaymentMethod.BANK if paid_npr else None,
            note="",
        )

    def pay_dues(self, when: datetime) -> None:
        with clock(when):
            pay_supplier(
                tenant=self.tenant,
                user=self.user,
                data=SupplierPaymentIn(
                    client_uuid=UUID(str(uuid7())),
                    supplier_id=self.sellers[1].pk,
                    amount_npr=10_000,
                    method=PaymentMethod.BANK,
                    paid_on=when.date(),
                    note="Cheque 004512",
                ),
            )

    def today(self, now: datetime) -> None:
        t0 = now - timedelta(hours=3)
        r1 = self.open_day(self.r1, t0)
        self.cash(r1, "CASH_IN", 2000, "Change from the bank", t0 + timedelta(minutes=5))
        for minute in (20, 45, 70, 95, 120):
            self.sell(self.r1, t0 + timedelta(minutes=minute))
        self.open_day(self.r2, t0 + timedelta(minutes=60))
        for minute in (80, 140):
            self.sell(self.r2, t0 + timedelta(minutes=minute))
        self.cash(r1, "EXPENSE", 150, "Tea and biscuits", t0 + timedelta(minutes=100), WhatFor.TEA)

        two_days_ago = self.bills_on(now.date() - timedelta(days=2))
        yesterday = self.bills_on(now.date() - timedelta(days=1))
        three_days_ago = self.bills_on(now.date() - timedelta(days=3))
        with clock(t0 + timedelta(minutes=130)):
            line = self.first_line(two_days_ago[0])
            return_items(
                tenant=self.tenant,
                user=self.user,
                sale_id=two_days_ago[0].pk,
                client_uuid=UUID(str(uuid7())),
                lines=[ReturnLineIn(line.pk, 1, damaged=False)],
                refund_method=Payment.Method.CASH,
            )
        with clock(t0 + timedelta(minutes=150)):
            cancel_sale(
                tenant=self.tenant,
                user=self.user,
                sale_id=yesterday[-1].pk,
                reason="Customer changed her mind",
            )
        self.exchange(three_days_ago[0], t0 + timedelta(minutes=165))
        who, amount = PAID_TODAY
        self.receive(self.customers[who], amount, PaymentMethod.CASH, t0 + timedelta(minutes=170))
        self.say(
            f"  today: {len(self.bills_on(now.date()))} bills, a return, a cancel, an exchange,"
            " credit received"
        )
        self.say("  Counter 1 and Counter 2 are open: close them from Cash & Day close")

    def open_day(self, register: Register, when: datetime) -> CashSession:
        day = UUID(str(uuid7()))
        self.push_cash(register, day, "OPEN", FLOAT_NPR, "", when, day)
        session: CashSession = CashSession.objects.for_tenant(self.tenant).get(client_uuid=day)
        return session

    def cash(
        self,
        session: CashSession,
        kind: Kind,
        amount: int,
        note: str,
        when: datetime,
        what_for: str = "",
    ) -> None:
        self.push_cash(
            session.register,
            UUID(str(uuid7())),
            kind,
            amount,
            note,
            when,
            session.client_uuid,
            what_for,
        )

    def expense(
        self,
        when: datetime,
        amount: int,
        paid_from: str,
        what_for: str,
        note: str,
        reversed_because: str,
    ) -> None:
        """Paid outside the drawer; reversed a minute later when typed wrongly."""
        with clock(when):
            made = add_expense(
                tenant=self.tenant,
                user=self.user,
                data=ExpenseIn(UUID(str(uuid7())), when.date(), amount, paid_from, what_for, note),
            )
        if reversed_because:
            with clock(when + timedelta(seconds=30)):
                reverse_expense(
                    tenant=self.tenant,
                    user=self.user,
                    expense_id=made.pk,
                    reason=reversed_because,
                )

    def push_cash(
        self,
        register: Register,
        step_uuid: UUID,
        kind: Kind,
        amount: int,
        note: str,
        when: datetime,
        day: UUID,
        what_for: str = "",
    ) -> None:
        step = CashStepIn(step_uuid, kind, day, amount, note, when, what_for)
        with clock(when):
            [result] = push_cash(
                tenant=self.tenant, user=self.user, register=register, steps=[step]
            )
        if result.status != "saved":
            raise CommandError(f"Cash step {kind} not saved: {result.code}")

    def close(self, session: CashSession, when: datetime, short: int) -> None:
        with clock(when):
            summary = day_summary(self.tenant, session)
            counted = summary.expected_cash_npr - short
            notes: dict[int, int] = {}
            left = counted
            for value in NOTES_NPR:
                notes[value], left = divmod(left, value)
            close_day(
                tenant=self.tenant,
                user=self.user,
                day_id=session.pk,
                close=CloseIn(
                    notes=notes,
                    coins_npr=left,
                    qr_merchant_npr=summary.qr_npr,
                    expected_cash_npr=summary.expected_cash_npr,
                    qr_npr=summary.qr_npr,
                    cash_reason="Gave NPR 50 too much change" if short else "",
                    qr_reason="",
                ),
            )

    # --- bills ---

    def sell(
        self,
        register: Register,
        when: datetime,
        pay: Any = None,
        customer: Customer | None = None,
    ) -> Sale:
        in_stock = [
            v for v in self.variants if self.stock.get(v.pk, 0) > 0 and v.product.code not in UNSOLD
        ]
        picked = self.rng.sample(in_stock, k=self.rng.choice((1, 1, 1, 2, 2, 3)))
        lines = []
        for variant in picked:
            qty = 2 if variant.price_npr < 2000 and self.rng.random() < 0.3 else 1
            qty = min(qty, self.stock[variant.pk])
            discount = Discount("percent", 10) if self.rng.random() < 0.2 else None
            lines.append(LineIn(variant.pk, qty, variant.price_npr, discount))
            self.stock[variant.pk] -= qty
        subtotal = sum(line.unit_price_npr * line.qty for line in lines)
        bill_discount = (
            Discount("npr", 100) if subtotal > 4000 and self.rng.random() < 0.3 else None
        )
        return self.push_sale(
            register, when, lines, bill_discount, pay or self.payments, customer=customer
        )

    def payments(self, total: int) -> list[PaymentIn]:
        roll = self.rng.random()
        if roll < 0.5:
            tendered = -(-total // 500) * 500 if self.rng.random() < 0.7 else total
            return [PaymentIn(Payment.Method.CASH, total, tendered)]
        if roll < 0.85 or total <= 2500:
            return [PaymentIn(Payment.Method.QR_STATIC, total)]
        return [
            PaymentIn(Payment.Method.QR_STATIC, 2000),
            PaymentIn(Payment.Method.CASH, total - 2000, -(-(total - 2000) // 100) * 100),
        ]

    def push_sale(
        self,
        register: Register,
        when: datetime,
        lines: list[LineIn],
        bill_discount: Discount | None,
        pay: Any,
        exchange: ExchangeIn | None = None,
        customer: Customer | None = None,
    ) -> Sale:
        amounts = compute_bill(
            [LineInput(line.unit_price_npr, line.qty, line.discount) for line in lines],
            bill_discount=bill_discount,
            vat_mode=self.settings.vat_mode,
            vat_rate_bp=self.settings.vat_rate_bp,
        )
        fiscal_year = fiscal_year_of(when)
        last = (
            BillSequence.objects.for_tenant(self.tenant)
            .filter(register=register, fiscal_year_bs=fiscal_year.code)
            .values_list("last_seq", flat=True)
            .first()
        )
        seq = (last or 0) + 1
        data = SaleIn(
            client_uuid=UUID(str(uuid7())),
            bill_no=f"{self.settings.bill_prefix}-{register.code}-{fiscal_year.code}-{seq:06d}",
            seq=seq,
            billed_at=when,
            vat_mode=self.settings.vat_mode,
            vat_rate_bp=self.settings.vat_rate_bp,
            bill_discount=bill_discount,
            lines=lines,
            payments=pay(amounts.total_npr),
            totals=TotalsIn(
                amounts.subtotal_npr, amounts.discount_npr, amounts.vat_npr, amounts.total_npr
            ),
            exchange=exchange,
            customer_id=customer.pk if customer else None,
        )
        with clock(when):
            [result] = push_sales(
                tenant=self.tenant,
                user=self.user,
                register=register,
                sales=[data],
                may_return=True,
                may_give_credit=True,
            )
        if result.status != "saved" or result.sale is None:
            raise CommandError(f"Bill {data.bill_no} not saved: {result.code}")
        return result.sale

    def exchange(self, old: Sale, when: datetime) -> None:
        """One item from an old bill brought back for a dearer one; the difference paid in cash."""
        back = self.first_line(old)
        dearer = next(
            v
            for v in self.variants
            if v.price_npr > back.total_npr + 500
            and self.stock.get(v.pk, 0) > 0
            and v.product.code not in UNSOLD
        )
        self.stock[dearer.pk] -= 1
        credit = back.total_npr

        def pay(total: int) -> list[PaymentIn]:
            return [
                PaymentIn(Payment.Method.EXCHANGE, credit),
                PaymentIn(Payment.Method.CASH, total - credit, -(-(total - credit) // 500) * 500),
            ]

        self.push_sale(
            self.r1,
            when,
            [LineIn(dearer.pk, 1, dearer.price_npr)],
            None,
            pay,
            ExchangeIn(old.pk, [ReturnLineIn(back.pk, 1, damaged=False)], Payment.Method.CASH),
        )

    # --- customers and credit (2D) ---

    def add_customers(self, when: datetime) -> None:
        with clock(when):
            self.customers = [
                create_customer(
                    tenant=self.tenant,
                    user=self.user,
                    fields={"name": name, "phone": phone, "address": address},
                )
                for name, phone, address in CUSTOMERS
            ]
        self.say(f"  {len(self.customers)} customers")

    def overdue_day(self, day: date) -> None:
        """Five weeks ago: one day, one bill, left wholly on credit and never paid."""
        session = self.open_day(self.r1, at(day, 10, 0))
        self.sell(self.r1, at(day, 13, 20), self.on_credit(0), self.customers[2])
        self.close(session, at(day, 20, 0), short=0)
        self.say(f"  {day}: a bill on credit, still owed")

    def customers_on(self, day: date, days_ago: int) -> None:
        """During a past day's opening hours, after its other bills."""
        if days_ago in CREDIT_BILLS:
            who, paid_now = CREDIT_BILLS[days_ago]
            self.credit_bills[days_ago] = self.sell(
                self.r1, at(day, 19, 42), self.on_credit(paid_now), self.customers[who]
            )
        if days_ago in NAMED_BILLS:
            self.sell(self.r1, at(day, 19, 46), None, self.customers[NAMED_BILLS[days_ago]])
        if days_ago == RETURN_FROM_CREDIT_DAY:
            sale = self.credit_bills[max(CREDIT_BILLS)]
            with clock(at(day, 19, 50)):
                return_items(
                    tenant=self.tenant,
                    user=self.user,
                    sale_id=sale.pk,
                    client_uuid=UUID(str(uuid7())),
                    lines=[ReturnLineIn(self.first_line(sale).pk, 1, damaged=False)],
                    refund_method=Payment.Method.CASH,
                )
        if days_ago in PAID_BACK:
            who, amount, method = PAID_BACK[days_ago]
            self.receive(self.customers[who], amount, method, at(day, 19, 54))

    def on_credit(self, paid_now: int) -> Any:
        def pay(total: int) -> list[PaymentIn]:
            cash = min(paid_now, total - 1)
            credit = [PaymentIn(Payment.Method.CREDIT, total - cash)]
            return [PaymentIn(Payment.Method.CASH, cash, cash), *credit] if cash else credit

        return pay

    def receive(self, customer: Customer, amount: int | None, method: str, when: datetime) -> None:
        """`amount` None: all they owe. Never more than they owe."""
        customer.refresh_from_db()
        amount = min(amount or customer.balance_npr, customer.balance_npr)
        with clock(when):
            receive_payment(
                tenant=self.tenant,
                user=self.user,
                data=ReceiveIn(
                    client_uuid=UUID(str(uuid7())),
                    customer_id=customer.pk,
                    amount_npr=amount,
                    method=method,
                    register=self.r1,
                    received_at=when,
                    note="",
                ),
            )

    def bills_on(self, day: date) -> list[Sale]:
        return list(
            Sale.objects.for_tenant(self.tenant)
            .filter(billed_at__gte=at(day, 0, 0), billed_at__lt=at(day + timedelta(days=1), 0, 0))
            .order_by("billed_at")
        )

    def first_line(self, sale: Sale) -> SaleLine:
        """A line of one item, so taking it back takes back exactly what it cost."""
        line: SaleLine = (
            SaleLine.objects.for_tenant(self.tenant)
            .filter(sale=sale, qty=1)
            .order_by("position")
            .first()
            or SaleLine.objects.for_tenant(self.tenant).filter(sale=sale).order_by("position")[0]
        )
        return line


def at(day: date, hour: int, minute: int) -> datetime:
    return datetime.combine(day, time(hour, minute), tzinfo=NEPAL)
