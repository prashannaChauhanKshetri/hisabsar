from django.conf import settings
from django.conf.urls.static import static
from django.urls import URLPattern, URLResolver, include, path

from apps.catalog import shop_views

urlpatterns: list[URLPattern | URLResolver] = [
    path("api/v1/", include("apps.core.urls")),
    path("api/v1/", include("apps.accounts.api.urls")),
    path("api/v1/", include("apps.catalog.api.urls")),
    path("api/v1/", include("apps.sales.api.urls")),
    path("api/v1/", include("apps.cashbook.api.urls")),
    path("api/v1/", include("apps.inventory.api.urls")),
    path("api/v1/", include("apps.reports.api.urls")),
    path("api/v1/", include("apps.purchasing.api.urls")),
    path("api/v1/", include("apps.parties.api.urls")),
    # The public online catalog (Phase 4): server-rendered pages, no login.
    path("shop", shop_views.shop_list, name="shop"),
    path("shop/<str:code>", shop_views.shop_detail, name="shop-product"),
]

# Development only: Django serves uploaded photos. In production Caddy or Cloudflare R2 serves
# them (Phase 0c); `static()` returns nothing when DEBUG is off.
urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
