from django.urls import path

from . import views

urlpatterns = [
    path("sync/push", views.SyncPushView.as_view(), name="sync-push"),
]
