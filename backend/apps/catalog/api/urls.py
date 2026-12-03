from django.urls import path

from . import views

urlpatterns = [
    path("options", views.OptionsView.as_view(), name="options"),
    path("categories", views.CategoriesView.as_view(), name="categories"),
    path("products", views.ProductsView.as_view(), name="products"),
    path("products/<uuid:product_id>", views.ProductDetailView.as_view(), name="product"),
    path(
        "products/<uuid:product_id>/variants",
        views.ProductVariantsView.as_view(),
        name="product-variants",
    ),
    path("variants/<uuid:variant_id>", views.VariantDetailView.as_view(), name="variant"),
    path(
        "variants/<uuid:variant_id>/movements",
        views.VariantMovementsView.as_view(),
        name="variant-movements",
    ),
    path(
        "variants/<uuid:variant_id>/price-changes",
        views.VariantPriceChangesView.as_view(),
        name="variant-price-changes",
    ),
]
