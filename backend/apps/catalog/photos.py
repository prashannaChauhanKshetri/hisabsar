"""Turning an uploaded photo into the two WebP files the app shows (P5).

Runs inside the request, without a job queue: a phone photo of up to 5 MB takes well under a
second. Memory is the real limit on a 2 GB server, so JPEGs are decoded at reduced size (`draft`)
and huge pixel counts are refused before decoding.
"""

import io
import warnings
from dataclasses import dataclass
from typing import IO

from PIL import Image, ImageOps, UnidentifiedImageError

from apps.core.problems import ProblemError

MAX_UPLOAD_BYTES = 5 * 1024 * 1024
FULL_SIZE = 1600  # long side of the product-page photo, px
THUMB_SIZE = 400  # long side of the list / Sell tile photo, px
MAX_PIXELS = 50_000_000  # 50 MP: more than any phone camera; refuses "decompression bombs"
ALLOWED_FORMATS = {"JPEG", "PNG", "WEBP"}
WEBP_QUALITY = 80

INVALID = ProblemError(
    status_code=400, code="invalid_image", title="Not a JPG, PNG or WebP photo we can read"
)


@dataclass(frozen=True)
class PreparedPhoto:
    image: bytes
    thumb: bytes
    width: int
    height: int


def _webp(img: Image.Image) -> bytes:
    out = io.BytesIO()
    # No `exif=` argument: camera data (GPS position, phone model) is not copied into the file.
    img.save(out, "WEBP", quality=WEBP_QUALITY, method=4)
    return out.getvalue()


def prepare_photo(upload: IO[bytes], size: int) -> PreparedPhoto:
    """Check the upload is a real photo, turn it upright, and make the two WebP files.

    The content decides, never the file name or the browser's content type.
    """
    if size > MAX_UPLOAD_BYTES:
        raise ProblemError(status_code=413, code="image_too_large", title="Photo is over 5 MB")
    try:
        with warnings.catch_warnings():
            # Pillow only warns between MAX_IMAGE_PIXELS and twice that; treat it as an error.
            warnings.simplefilter("error", Image.DecompressionBombWarning)
            with Image.open(upload) as opened:
                if opened.format not in ALLOWED_FORMATS:
                    raise INVALID
                width, height = opened.size
                if width * height > MAX_PIXELS:
                    raise INVALID
                opened.draft("RGB", (FULL_SIZE, FULL_SIZE))  # JPEG: decode at 1/2, 1/4 or 1/8
                # Phones store "rotate 90°" as EXIF; apply it, since EXIF is dropped below.
                img = ImageOps.exif_transpose(opened)
                img = img.convert("RGBA" if img.mode in {"RGBA", "LA", "P"} else "RGB")
                img.thumbnail((FULL_SIZE, FULL_SIZE), Image.Resampling.LANCZOS)
                image = _webp(img)
                full_width, full_height = img.size
                img.thumbnail((THUMB_SIZE, THUMB_SIZE), Image.Resampling.LANCZOS)
                thumb = _webp(img)
    except (UnidentifiedImageError, Image.DecompressionBombError, Image.DecompressionBombWarning):
        raise INVALID from None
    except OSError:  # truncated or corrupt file
        raise INVALID from None
    return PreparedPhoto(image=image, thumb=thumb, width=full_width, height=full_height)
