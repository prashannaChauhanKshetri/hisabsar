from django.urls import path

from . import views

urlpatterns = [
    path("customers", views.CustomersView.as_view(), name="customers"),
    path("customers/<uuid:customer_id>", views.CustomerDetailView.as_view(), name="customer"),
    path(
        "customers/<uuid:customer_id>/ledger",
        views.CustomerLedgerView.as_view(),
        name="customer-ledger",
    ),
    path(
        "customers/<uuid:customer_id>/bills",
        views.CustomerBillsView.as_view(),
        name="customer-bills",
    ),
    path(
        "customers/<uuid:customer_id>/payments",
        views.CustomerPaymentsView.as_view(),
        name="customer-payments",
    ),
    path(
        "customers/<uuid:customer_id>/payments/<uuid:payment_id>/reverse",
        views.CustomerPaymentReverseView.as_view(),
        name="customer-payment-reverse",
    ),
]
