from django.urls import path

from . import views

urlpatterns = [
    path("stock", views.StockView.as_view(), name="stock"),
    path("stock/summary", views.StockSummaryView.as_view(), name="stock-summary"),
    path("stock/adjustments", views.StockAdjustmentsView.as_view(), name="stock-adjustments"),
    path("stock/counts", views.StockCountsView.as_view(), name="stock-counts"),
    path("stock/counts/preview", views.StockCountPreviewView.as_view(), name="stock-count-preview"),
    path("stock/counts/<uuid:count_id>", views.StockCountDetailView.as_view(), name="stock-count"),
]
