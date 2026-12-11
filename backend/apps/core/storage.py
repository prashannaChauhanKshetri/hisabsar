"""Uploaded files in Cloudflare R2, served from the shop's own address (Phase 0c, ADR 0019).

Files are written to and deleted from the R2 bucket, but their links stay `/media/<name>` on the
shop's own domain, as in development. The web container fetches `/media/*` from the bucket's public
address and Cloudflare caches the answer. Keeping the address the same means the app's offline
photo cache (it caches same-origin `/media/`) and the Content-Security-Policy (`img-src 'self'`)
work unchanged.
"""

from django.conf import settings
from django.utils.encoding import filepath_to_uri
from storages.backends.s3 import S3Storage  # type: ignore[import-untyped]


class MediaStorage(S3Storage):  # type: ignore[misc]
    def url(
        self,
        name: str,
        parameters: object = None,
        expire: object = None,
        http_method: object = None,
    ) -> str:
        return f"{settings.MEDIA_URL}{filepath_to_uri(name)}"
