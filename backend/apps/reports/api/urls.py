from django.urls import path

from . import views

urlpatterns = [
    path("reports/dashboard", views.DashboardView.as_view(), name="reports-dashboard"),
]
