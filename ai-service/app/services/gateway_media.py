"""Fetching a stored video back from the gateway (technical debt ARCH-3).

WHY THIS EXISTS
    Video used to reach this service as an absolute filesystem path built by the
    Express worker -- `C:\\...\\backend\\uploads\\<name>.mp4` -- which this
    service handed straight to ffmpeg. That worked only because both processes
    ran on the same machine, and it silently depended on the worker's working
    directory as well. Documents never had that problem: they have always
    travelled as a URL, fetched back through the gateway's authenticated
    /uploads route with the shared service token.

    Video now does the same. This module is the fetch half.

WHY IT IS NOT `loaders/formats.download_to_temp`
    That helper buffers the whole response with `response.content`, which is
    reasonable for a document capped at 50MB and is not reasonable for a
    recording measured in gigabytes. This one streams to disk and enforces a
    ceiling while the bytes arrive.

    The service-token header is built here rather than imported from there
    deliberately: `SEC-2`'s suite reads `formats.py` and asserts the header is
    attached before `requests.get`, so moving that code would silently weaken a
    security guard belonging to another item. Two short header constructions is
    the cheaper of the two mistakes, and this note is why.

WHY THE ORIGIN CHECK IS LOAD-BEARING
    Accepting a URL is what makes this service fetch things, and a `youtube`
    video record stores a URL the *student* supplied. Without an allow-list a
    request could point this service at an internal address, a cloud metadata
    endpoint, or `file://`. The gateway refuses to forward anything but an
    upload; this is the second of the two locks, so neither side is the only
    thing standing between a user-supplied string and an outbound request.
"""

import logging
import os
import tempfile
from urllib.parse import urlsplit

import requests

from app.config.llm_settings import llm_settings

logger = logging.getLogger(__name__)

# Read in 1MB pieces: large enough that the syscall overhead is irrelevant next
# to the transfer, small enough that the ceiling below is enforced promptly.
CHUNK_BYTES = 1024 * 1024

# How long to wait for the gateway to start responding. Not a cap on the whole
# transfer -- a large recording legitimately takes minutes -- but a stalled
# connection must not hold the job open forever.
CONNECT_TIMEOUT_SECONDS = 30
READ_TIMEOUT_SECONDS = 120


class VideoSourceRejected(ValueError):
    """The URL is not a stored upload on the configured gateway."""


class VideoTooLarge(ValueError):
    """The download exceeded the configured ceiling and was abandoned."""


def _allowed_origin() -> tuple:
    parts = urlsplit(llm_settings.GATEWAY_BASE_URL)
    return (parts.scheme.lower(), parts.hostname, parts.port)


def assert_gateway_upload_url(url: str) -> str:
    """Returns the stored filename, or raises `VideoSourceRejected`.

    Everything is checked positively: the URL must be an http(s) URL on the
    configured gateway origin, addressing exactly one file directly under
    /uploads/. Anything else -- another host, another scheme, a path that walks
    out of the directory, embedded credentials -- is refused rather than
    filtered, so a shape nobody anticipated fails closed.
    """
    if not url or not isinstance(url, str):
        raise VideoSourceRejected("No video URL was supplied.")

    parts = urlsplit(url)

    if parts.scheme.lower() not in ("http", "https"):
        raise VideoSourceRejected(f"Unsupported URL scheme: {parts.scheme or 'none'}.")

    # Credentials in the authority would let a URL name one host and authenticate
    # somewhere else, and no legitimate gateway URL carries them.
    if parts.username or parts.password:
        raise VideoSourceRejected("Credentials are not accepted in a video URL.")

    if (parts.scheme.lower(), parts.hostname, parts.port) != _allowed_origin():
        raise VideoSourceRejected("Video URL is not on the configured gateway origin.")

    path = parts.path or ""
    if not path.startswith("/uploads/"):
        raise VideoSourceRejected("Video URL does not address a stored upload.")

    filename = path[len("/uploads/"):]

    # One segment, and a real name. `os.path.basename` is not used to *sanitise*
    # here -- a mismatch is refused outright rather than silently corrected, so a
    # traversal attempt cannot be quietly turned into a different valid request.
    if not filename or "/" in filename or "\\" in filename:
        raise VideoSourceRejected("Video URL must name exactly one stored file.")
    if filename in (".", "..") or filename != os.path.basename(filename):
        raise VideoSourceRejected("Video URL must name exactly one stored file.")

    return filename


def download_video_to_temp(video_url: str, directory: str) -> str:
    """Streams a stored video into `directory` and returns the local path.

    The caller owns the file. `process_video_and_store` passes the temporary
    directory it already opens for the extracted audio, so the video is removed
    with it on every exit path including a crash.

    Raises `VideoSourceRejected` for a URL that is not a gateway upload,
    `VideoTooLarge` past the ceiling, and `requests.HTTPError` for a non-success
    response -- a 401 when the service token is wrong or unset, a 404 when the
    gateway cannot resolve the file's owner.
    """
    filename = assert_gateway_upload_url(video_url)

    headers = {}
    if llm_settings.GATEWAY_SERVICE_TOKEN:
        headers["X-Service-Token"] = llm_settings.GATEWAY_SERVICE_TOKEN

    limit = llm_settings.MAX_VIDEO_DOWNLOAD_BYTES
    suffix = os.path.splitext(filename)[1] or ".mp4"
    destination = os.path.join(directory, f"source{suffix}")

    logger.info("Fetching video %s from the gateway", filename)

    with requests.get(
        video_url,
        headers=headers,
        stream=True,
        timeout=(CONNECT_TIMEOUT_SECONDS, READ_TIMEOUT_SECONDS),
        # The gateway serves the file directly; a redirect would be a different
        # resource, and following one would leave the origin check behind.
        allow_redirects=False,
    ) as response:
        response.raise_for_status()

        written = 0
        try:
            with open(destination, "wb") as handle:
                for chunk in response.iter_content(chunk_size=CHUNK_BYTES):
                    if not chunk:
                        continue
                    written += len(chunk)
                    # Enforced against bytes actually received, never against a
                    # Content-Length header the sender controls.
                    if written > limit:
                        raise VideoTooLarge(
                            f"Video exceeds the {limit} byte download limit."
                        )
                    handle.write(chunk)
        except BaseException:
            # A partial file is worse than none: it would reach ffmpeg and fail
            # as a corrupt stream rather than as the transfer problem it is.
            if os.path.exists(destination):
                os.remove(destination)
            raise

    logger.info("Fetched %s (%d bytes)", filename, written)
    return destination
