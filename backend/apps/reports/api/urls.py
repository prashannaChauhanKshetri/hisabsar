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
    path("reports/slow-movers", views.SlowMoversView.as_view(), name="reports-slow-movers"),
    path(
        "reports/slow-movers:export",
        views.SlowMoversExportView.as_view(),
        name="reports-slow-movers-export",
    ),
    path("reports/stock-value", views.StockValueView.as_view(), name="reports-stock-value"),
    path(
        "reports/stock-value:export",
        views.StockValueExportView.as_view(),
        name="reports-stock-value-export",
    ),
    path("reports/purchases", views.PurchasesView.as_view(), name="reports-purchases"),
    path(
        "reports/purchases:export",
        views.PurchasesExportView.as_view(),
        name="reports-purchases-export",
    ),
]
