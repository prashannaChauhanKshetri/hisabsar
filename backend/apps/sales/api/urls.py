from django.urls import path

from . import views

urlpatterns = [
    path("sales", views.SalesView.as_view(), name="sales"),
    path("sales/<uuid:sale_id>", views.SaleDetailView.as_view(), name="sale"),
    path("sales/<uuid:sale_id>/cancel", views.SaleCancelView.as_view(), name="sale-cancel"),
    path("sales/<uuid:sale_id>/returns", views.SaleReturnsView.as_view(), name="sale-returns"),
    path("sync/push", views.SyncPushView.as_view(), name="sync-push"),
    path("sync/pull", views.SyncPullView.as_view(), name="sync-pull"),
    path("shop", views.ShopView.as_view(), name="shop"),
    path("shop/logo", views.ShopLogoView.as_view(), name="shop-logo"),
    path("shop/brand", views.ShopBrandView.as_view(), name="shop-brand"),
    path("registers", views.RegistersView.as_view(), name="registers"),
]
