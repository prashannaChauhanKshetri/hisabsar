from django.urls import path

from . import views

urlpatterns = [
    path("reports/dashboard", views.DashboardView.as_view(), name="reports-dashboard"),
    path("reports/sales-summary", views.SalesSummaryView.as_view(), name="reports-sales-summary"),
    path(
        "reports/sales-summary:export",
        views.SalesSummaryExportView.as_view(),
        name="reports-sales-summary-export",
    ),
    path("reports/payments", views.PaymentsView.as_view(), name="reports-payments"),
    path(
        "reports/payments:export",
        views.PaymentsExportView.as_view(),
        name="reports-payments-export",
    ),
    path("reports/items", views.ItemsView.as_view(), name="reports-items"),
    path("reports/items:export", views.ItemsExportView.as_view(), name="reports-items-export"),
]
