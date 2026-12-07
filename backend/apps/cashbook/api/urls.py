from django.urls import path

from . import views

urlpatterns = [
    path("cash/push", views.CashPushView.as_view(), name="cash-push"),
    path("cash/day", views.CashDayView.as_view(), name="cash-day"),
    path("cash/days", views.CashDaysView.as_view(), name="cash-days"),
    path("cash/days/<uuid:day_id>", views.CashDayDetailView.as_view(), name="cash-day-detail"),
    path("cash/days/<uuid:day_id>/close", views.CashCloseView.as_view(), name="cash-close"),
]
