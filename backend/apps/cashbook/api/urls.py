from django.urls import path

from . import views

urlpatterns = [
    path("cash/push", views.CashPushView.as_view(), name="cash-push"),
    path("cash/day", views.CashDayView.as_view(), name="cash-day"),
]
