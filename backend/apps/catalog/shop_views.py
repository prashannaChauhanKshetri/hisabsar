"""The public catalog pages, rendered on the server (ADR 0018): no login, no JavaScript, no forms.

The shop comes from the subdomain (TenantMiddleware), as everywhere. A catalog switched off, a
product not chosen, no longer on sale or in another shop: all the same 404.
"""

import time

from django.core.cache import cache
from django.http import HttpRequest, HttpResponse
from django.shortcuts import render
from django.views.decorators.http import require_safe

from . import selectors, shop
from .online import catalog_settings

# Pages a minute from one address: a person browsing makes a few, a scraper many more.
RATE_LIMIT = 120
CACHE_SECONDS = 60  # a size sold at the counter leaves the page within a minute


def _lang(request: HttpRequest) -> str:
    return "ne" if request.GET.get("lang") == "ne" else "en"


def _too_many(request: HttpRequest) -> bool:
    """Per address and minute. Counted per server process (the local cache); Caddy limits too."""
    key = f"shop-rate:{request.META.get('REMOTE_ADDR', '')}:{int(time.time() // 60)}"
    if cache.add(key, 1, timeout=60):
        return False
    try:
        return cache.incr(key) > RATE_LIMIT
    except ValueError:  # expired between add and incr
        return False


def _page(request: HttpRequest, template: str, context: dict[str, object]) -> HttpResponse:
    response = render(request, template, context)
    response["Cache-Control"] = f"public, max-age={CACHE_SECONDS}"
    return response


def _refused(request: HttpRequest, status: int, lang: str) -> HttpResponse:
    key = "busy" if status == 429 else "not_found"
    response = render(
        request,
        "shop/refused.html",
        {"lang": lang, "t": shop.TEXT[lang], "message": shop.TEXT[lang][key]},
        status=status,
    )
    if status == 429:
        response["Retry-After"] = "60"
    return response


@require_safe
def shop_list(request: HttpRequest) -> HttpResponse:
    lang = _lang(request)
    if _too_many(request):
        return _refused(request, 429, lang)
    tenant = request.tenant  # type: ignore[attr-defined]
    settings = catalog_settings(tenant)
    if not settings.on:
        return _refused(request, 404, lang)
    products = list(selectors.public_products(tenant))
    chosen = request.GET.get("c", "")
    shown = [p for p in products if not chosen or str(p.category_id) == chosen]
    the_shop = shop.shop_of(tenant, settings)
    tiles = shop.tiles(shown, settings, lang)
    return _page(
        request,
        "shop/list.html",
        {
            "lang": lang,
            "t": shop.TEXT[lang],
            "shop": the_shop,
            "chips": shop.chips(products, chosen, lang),
            "tiles": tiles,
            "other_lang": shop.link("/shop", "en" if lang == "ne" else "ne", c=chosen),
            "page_url": request.build_absolute_uri("/shop"),
            "og_image": request.build_absolute_uri(tiles[0].photo)
            if tiles and tiles[0].photo
            else "",
        },
    )


@require_safe
def shop_detail(request: HttpRequest, code: str) -> HttpResponse:
    lang = _lang(request)
    if _too_many(request):
        return _refused(request, 429, lang)
    tenant = request.tenant  # type: ignore[attr-defined]
    settings = catalog_settings(tenant)
    product = selectors.public_products(tenant).filter(code=code).first() if settings.on else None
    if product is None:
        return _refused(request, 404, lang)
    colour = request.GET.get("colour", "")
    size = request.GET.get("size", "")
    page_url = request.build_absolute_uri(request.path)
    the_shop = shop.shop_of(tenant, settings)
    item = shop.detail(
        product, the_shop, settings, selectors.option_order(tenant), lang, colour, size, page_url
    )
    params = {"colour": colour, "size": size}
    return _page(
        request,
        "shop/detail.html",
        {
            "lang": lang,
            "t": shop.TEXT[lang],
            "shop": the_shop,
            "item": item,
            "back": shop.link("/shop", lang),
            "other_lang": shop.link(request.path, "en" if lang == "ne" else "ne", **params),
            "page_url": page_url,
            "og_image": request.build_absolute_uri(item.photos[0]) if item.photos else "",
        },
    )
