"""The public catalog pages (`/shop`, `/shop/<code>`): what a customer may see, and nothing more.

SECURITY: the pages get these dataclasses, never a model. Each public field is listed here by
hand, so a cost, a stock count or a barcode can only reach the page if someone adds it here.
"""

from dataclasses import dataclass
from typing import Any
from urllib.parse import quote, urlencode

from django.core.files.storage import default_storage

from .models import Product, Variant
from .online import CatalogSettings, whatsapp_number

LANGS = ("en", "ne")
NEPALI_DIGITS = str.maketrans("0123456789", "०१२३४५६७८९")

TEXT: dict[str, dict[str, str]] = {
    "en": {
        "all": "All",
        "ask_price": "Ask for price",
        "sold_out": "Sold out",
        "empty": "No designs to show yet. Ask us on WhatsApp.",
        "colours": "Colours",
        "sizes": "Sizes",
        "fabric": "Fabric",
        "code": "Design code",
        "ask": "Ask on WhatsApp",
        "tiktok": "Watch on TikTok",
        "shop_tiktok": "TikTok",
        "whatsapp": "WhatsApp",
        "call": "Call",
        "back": "All designs",
        "choose": "Choose a colour and size, then ask.",
        "not_in_stock": "not in stock",
        "other_lang": "नेपाली",
        "message": "Hello, is {name} ({choice}) available? {url}",
        "message_plain": "Hello, is {name} available? {url}",
        "not_found": "This page is not here.",
        "busy": "Too many requests. Please wait a minute.",
    },
    "ne": {
        "all": "सबै",
        "ask_price": "मूल्य सोध्नुहोस्",
        "sold_out": "सकियो",
        "empty": "अहिले देखाउने डिजाइन छैन। व्हाट्सएपमा सोध्नुहोस्।",
        "colours": "रङ",
        "sizes": "साइज",
        "fabric": "कपडा",
        "code": "डिजाइन कोड",
        "ask": "व्हाट्सएपमा सोध्नुहोस्",
        "tiktok": "टिकटकमा हेर्नुहोस्",
        "shop_tiktok": "टिकटक",
        "whatsapp": "व्हाट्सएप",
        "call": "फोन गर्नुहोस्",
        "back": "सबै डिजाइन",
        "choose": "रङ र साइज छानेर सोध्नुहोस्।",
        "not_in_stock": "स्टकमा छैन",
        "other_lang": "English",
        "message": "नमस्ते, {name} ({choice}) पाइन्छ? {url}",
        "message_plain": "नमस्ते, {name} पाइन्छ? {url}",
        "not_found": "यो पेज छैन।",
        "busy": "धेरै अनुरोध भयो। एक मिनेट पर्खनुहोस्।",
    },
}


def format_npr(amount: int, lang: str) -> str:
    """`NPR 1,25,000`: lakh grouping, whole rupees, Nepali digits in Nepali."""
    digits = str(abs(amount))
    head, tail = digits[:-3], digits[-3:]
    groups: list[str] = []
    while len(head) > 2:
        groups.insert(0, head[-2:])
        head = head[:-2]
    if head:
        groups.insert(0, head)
    text = ",".join([*groups, tail]) if groups else tail
    text = f"NPR {'-' if amount < 0 else ''}{text}"
    return text.translate(NEPALI_DIGITS) if lang == "ne" else text


def _price(prices: list[int], lang: str) -> str:
    low, high = min(prices), max(prices)
    if low == high:
        return format_npr(low, lang)
    return f"{format_npr(low, lang)} \N{EN DASH} {format_npr(high, lang).removeprefix('NPR ')}"


def _in_stock(variant: Variant) -> bool:
    return int(getattr(variant, "on_hand", 0)) > 0  # annotated by selectors.public_products


def _name(product: Product, lang: str) -> str:
    return (product.name_ne if lang == "ne" and product.name_ne else product.name) or product.code


@dataclass(frozen=True)
class Shop:
    name: str
    address: str
    phone: str
    logo: str | None
    whatsapp: str | None  # 977 + ten digits, for wa.me
    tiktok: str


@dataclass(frozen=True)
class Chip:
    label: str
    href: str
    selected: bool


@dataclass(frozen=True)
class Tile:
    code: str
    name: str
    href: str
    price: str
    photo: str | None
    sold_out: bool


@dataclass(frozen=True)
class Option:
    label: str
    href: str | None  # None: not in stock, nothing to choose
    selected: bool
    swatch: str = ""


@dataclass(frozen=True)
class Detail:
    code: str
    name: str
    category: str
    fabric: str
    description: str
    price: str
    photos: list[str]
    colours: list[Option]
    sizes: list[Option]
    sold_out: bool
    tiktok: str
    ask_href: str | None
    chosen: bool


def shop_of(tenant: Any, settings: CatalogSettings) -> Shop:
    number = settings.whatsapp or whatsapp_number(tenant.phone or "")
    return Shop(
        name=tenant.name,
        address=tenant.address,
        phone=tenant.phone,
        logo=str(default_storage.url(tenant.logo)) if tenant.logo else None,
        whatsapp=f"977{number}" if number else None,
        tiktok=settings.tiktok,
    )


def link(path: str, lang: str, **params: str) -> str:
    query = {k: v for k, v in params.items() if v}
    if lang != "en":
        query["lang"] = lang
    return f"{path}?{urlencode(query)}" if query else path


def _cover(product: Product) -> str | None:
    photos = list(product.photos.all())
    shared = [p for p in photos if not p.colour] or photos
    return str(default_storage.url(shared[0].thumb)) if shared else None


def tiles(products: list[Product], settings: CatalogSettings, lang: str) -> list[Tile]:
    out = []
    for product in products:
        variants = list(product.variants.all())
        if not variants:
            continue
        out.append(
            Tile(
                code=product.code,
                name=_name(product, lang),
                href=link(f"/shop/{quote(product.code)}", lang),
                price=(
                    _price([v.price_npr for v in variants], lang)
                    if settings.prices == "show"
                    else TEXT[lang]["ask_price"]
                ),
                photo=_cover(product),
                sold_out=not any(_in_stock(v) for v in variants),
            )
        )
    return out


def chips(products: list[Product], chosen: str, lang: str) -> list[Chip]:
    """One chip per category that has a product on the page, in the shop's order."""
    seen: dict[str, Any] = {}
    for product in products:
        if product.category_id and str(product.category_id) not in seen:
            seen[str(product.category_id)] = product.category
    if len(seen) < 2:
        return []
    ordered = sorted(seen.items(), key=lambda kv: (kv[1].sort_order, kv[1].name))
    return [
        Chip(TEXT[lang]["all"], link("/shop", lang), not chosen),
        *(
            Chip(
                (c.name_ne if lang == "ne" and c.name_ne else c.name),
                link("/shop", lang, c=key),
                key == chosen,
            )
            for key, c in ordered
        ),
    ]


def detail(
    product: Product,
    shop: Shop,
    settings: CatalogSettings,
    order: dict[tuple[str, str], tuple[int, str]],
    lang: str,
    colour: str,
    size: str,
    page_url: str,
) -> Detail:
    text = TEXT[lang]
    variants = list(product.variants.all())
    in_stock = [v for v in variants if _in_stock(v)]

    def rank(kind: str, value: str) -> tuple[int, str]:
        return (order.get((kind, value), (10_000, ""))[0], value)

    colour = colour if any(v.colour == colour for v in variants) else ""
    size = size if any(v.size == size for v in variants) else ""
    path = f"/shop/{quote(product.code)}"

    colours = [
        Option(
            label=value,
            href=(
                link(path, lang, colour="" if value == colour else value, size=size)
                if any(v.colour == value and (not size or v.size == size) for v in in_stock)
                else None
            ),
            selected=value == colour,
            swatch=order.get(("colour", value), (0, ""))[1],
        )
        for value in sorted(
            {v.colour for v in variants if v.colour}, key=lambda c: rank("colour", c)
        )
    ]
    sizes = [
        Option(
            label=value,
            href=(
                link(path, lang, colour=colour, size="" if value == size else value)
                if any(v.size == value and (not colour or v.colour == colour) for v in in_stock)
                else None
            ),
            selected=value == size,
        )
        for value in sorted({v.size for v in variants if v.size}, key=lambda s: rank("size", s))
    ]

    matching = [
        v for v in variants if (not colour or v.colour == colour) and (not size or v.size == size)
    ] or variants
    photos = [p for p in product.photos.all() if not p.colour or not colour or p.colour == colour]
    name = _name(product, lang)
    choice = ", ".join(x for x in (size, colour) if x)
    message = (
        text["message"].format(name=name, choice=choice, url=page_url)
        if choice
        else text["message_plain"].format(name=name, url=page_url)
    )
    category = product.category
    return Detail(
        code=product.code,
        name=name,
        category=(
            (category.name_ne if lang == "ne" and category.name_ne else category.name)
            if category
            else ""
        ),
        fabric=product.fabric,
        description=product.description,
        price=(
            _price([v.price_npr for v in matching], lang)
            if settings.prices == "show"
            else text["ask_price"]
        ),
        photos=[str(default_storage.url(p.image)) for p in photos],
        colours=colours,
        sizes=sizes,
        sold_out=not in_stock,
        tiktok=product.tiktok_url,
        ask_href=(
            f"https://wa.me/{shop.whatsapp}?{urlencode({'text': message})}"
            if shop.whatsapp
            else None
        ),
        chosen=bool(choice),
    )
