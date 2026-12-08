"""R6 purchases by supplier: what the shop bought in a period, what it paid, and what it owes now.

A purchase counts on the date of the supplier's bill (`billed_on`); a cancelled one is left out. A
payment counts on the day it was paid, unless it was reversed. A supplier paid in the period but not
billed in it has a row too, so the period's payments are all there.
"""

from dataclasses import dataclass
from datetime import date

from django.db.models import Count, Sum

from apps.purchasing.models import Purchase, PurchaseLine, Supplier, SupplierPayment
from apps.tenancy.models import Tenant


@dataclass(frozen=True)
class PurchasesRow:
    key: str  # the supplier's id; "" for the total
    name: str
    purchases: int  # supplier bills, not cancelled
    pieces: int
    subtotal_npr: int  # before VAT
    vat_npr: int
    total_npr: int
    paid_npr: int  # paid in the period, not reversed
    owed_npr: int  # now; below 0 when the supplier owes the shop


@dataclass(frozen=True)
class Purchases:
    rows: list[PurchasesRow]
    total: PurchasesRow


def purchases(tenant: Tenant, first_day: date, last_day: date) -> Purchases:
    days = (first_day, last_day)
    bills = Purchase.objects.for_tenant(tenant).filter(
        status=Purchase.Status.POSTED, billed_on__range=days
    )
    bought = {
        r["supplier_id"]: r
        for r in bills.values("supplier_id").annotate(
            n=Count("id"), subtotal=Sum("subtotal_npr"), vat=Sum("vat_npr"), total=Sum("total_npr")
        )
    }
    pieces = {
        r["purchase__supplier_id"]: r["pieces"]
        for r in PurchaseLine.objects.for_tenant(tenant)
        .filter(purchase__in=bills)
        .values("purchase__supplier_id")
        .annotate(pieces=Sum("qty"))
    }
    paid = {
        r["supplier_id"]: r["paid"]
        for r in SupplierPayment.objects.for_tenant(tenant)
        .filter(paid_on__range=days, reversed_at=None)
        .values("supplier_id")
        .annotate(paid=Sum("amount_npr"))
    }
    suppliers = (
        Supplier.objects.for_tenant(tenant)
        .filter(id__in=set(bought) | set(paid))
        .values("id", "name", "balance_npr")
    )

    rows = []
    for s in suppliers:
        b = bought.get(s["id"], {})
        rows.append(
            PurchasesRow(
                key=str(s["id"]),
                name=s["name"],
                purchases=b.get("n", 0),
                pieces=pieces.get(s["id"], 0),
                subtotal_npr=b.get("subtotal", 0),
                vat_npr=b.get("vat", 0),
                total_npr=b.get("total", 0),
                paid_npr=paid.get(s["id"], 0),
                owed_npr=s["balance_npr"],
            )
        )
    rows.sort(key=lambda r: (-r.total_npr, -r.paid_npr, r.name.lower()))
    return Purchases(
        rows=rows,
        total=PurchasesRow(
            key="",
            name="",
            purchases=sum(r.purchases for r in rows),
            pieces=sum(r.pieces for r in rows),
            subtotal_npr=sum(r.subtotal_npr for r in rows),
            vat_npr=sum(r.vat_npr for r in rows),
            total_npr=sum(r.total_npr for r in rows),
            paid_npr=sum(r.paid_npr for r in rows),
            owed_npr=sum(r.owed_npr for r in rows),
        ),
    )
