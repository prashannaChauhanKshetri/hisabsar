from django.urls import path

from . import imports, views

urlpatterns = [
    path("options", views.OptionsView.as_view(), name="options"),
    path("catalog/settings", views.CatalogSettingsView.as_view(), name="catalog-settings"),
    path("categories", views.CategoriesView.as_view(), name="categories"),
    path("products", views.ProductsView.as_view(), name="products"),
    path("products/import", imports.ImportView.as_view(), name="products-import"),
    path(
        "products/import/preview",
        imports.ImportPreviewView.as_view(),
        name="products-import-preview",
    ),
    path(
        "products/import/template",
        imports.ImportTemplateView.as_view(),
        name="products-import-template",
    ),
    path("products/<uuid:product_id>", views.ProductDetailView.as_view(), name="product"),
    path(
        "products/<uuid:product_id>/variants",
        views.ProductVariantsView.as_view(),
        name="product-variants",
    ),
    path(
        "products/<uuid:product_id>/photos",
        views.ProductPhotosView.as_view(),
        name="product-photos",
    ),
    path("photos/<uuid:photo_id>", views.PhotoDetailView.as_view(), name="photo"),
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
