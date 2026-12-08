from django.urls import path

from . import views

urlpatterns = [
    path("suppliers", views.SuppliersView.as_view(), name="suppliers"),
    path("suppliers/<uuid:supplier_id>", views.SupplierDetailView.as_view(), name="supplier"),
    path(
        "suppliers/<uuid:supplier_id>/ledger",
        views.SupplierLedgerView.as_view(),
        name="supplier-ledger",
    ),
    path(
        "suppliers/<uuid:supplier_id>/payments",
        views.SupplierPaymentsView.as_view(),
        name="supplier-payments",
    ),
    path(
        "suppliers/<uuid:supplier_id>/payments/<uuid:payment_id>/reverse",
        views.SupplierPaymentReverseView.as_view(),
        name="supplier-payment-reverse",
    ),
    path("purchases", views.PurchasesView.as_view(), name="purchases"),
    path("purchases/<uuid:purchase_id>", views.PurchaseDetailView.as_view(), name="purchase"),
    path(
        "purchases/<uuid:purchase_id>/cancel",
        views.PurchaseCancelView.as_view(),
        name="purchase-cancel",
    ),
]
