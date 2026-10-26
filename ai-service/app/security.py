"""Authenticates inbound gateway requests (technical debt SEC-10).

WHY THIS EXISTS
    Until SEC-10 this service accepted every request that reached it. None of
    its eight routers declared a dependency, a security scheme or middleware, so
    anything able to open a socket to port 8000 could spend model time, submit
    arbitrary text for summarization, and -- because retrieval is scoped by the
    `filters` object the *caller* supplies -- read whatever a crafted filter
    reached in Qdrant. The per-student isolation the system rests on is enforced
    by the gateway choosing those filters; an unauthenticated caller chooses its
    own.

THE CREDENTIAL IS THE ONE THAT ALREADY EXISTS
    `GATEWAY_SERVICE_TOKEN` is the shared secret for the gateway <-> AI service
    trust boundary. SEC-2 already uses it in the other direction: this service
    presents it as `X-Service-Token` when fetching an uploaded document back
    from the gateway (see `app/loaders/formats.py`). It holds the same value as
    `AI_SERVICE_TOKEN` in the gateway's environment.

    One boundary between one pair of services gets one secret. A second secret
    would buy nothing -- each side already holds a credential the other honours,
    so compromising either yields no privilege it did not already have -- and
    would leave four token names for two secrets across two services, which is
    the exact confusion the SEC-10 register entry warned about.

WHAT IT DOES NOT DO
    It does not identify a *student*. This service holds no session and makes no
    authorization decision; it authenticates the caller as the gateway and
    nothing more. Ownership remains the gateway's to enforce, which is why
    `filters.userId` is still required by `chat.py` on top of this.
"""

import secrets
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config.llm_settings import llm_settings

# auto_error=False because HTTPBearer's own errors are 403 and say "Not
# authenticated" for a missing header and a malformed one alike. Handling it
# here keeps the status at 401 -- the code that means "authenticate and retry" --
# while still declaring the scheme in the OpenAPI document.
_bearer = HTTPBearer(
    auto_error=False,
    scheme_name="GatewayServiceToken",
    description="The shared gateway <-> AI service secret (GATEWAY_SERVICE_TOKEN).",
)

# One message for every failure. A caller must not be able to tell a wrong token
# from an unconfigured server, a missing header from a malformed one: each
# distinction is a fact about this service's configuration that an unauthorized
# caller has no business learning.
_DENIED = "Not authenticated."


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail=_DENIED,
        headers={"WWW-Authenticate": "Bearer"},
    )


def require_gateway_token(
    credentials: Optional[HTTPAuthorizationCredentials] = Depends(_bearer),
) -> None:
    """Rejects any caller that does not present the shared gateway secret.

    Raises 401 for a missing header, a non-Bearer scheme, an empty or wrong
    token, and -- deliberately first -- for a server with no token configured.
    Misconfiguration closes this service rather than opening it, mirroring what
    `uploads.routes.js` does on the gateway.
    """
    expected: Optional[str] = llm_settings.GATEWAY_SERVICE_TOKEN

    # Fail closed. An unset token is a broken deployment, not an invitation, and
    # it is checked before the credential so no configuration can make the
    # comparison below optional.
    if not expected:
        raise _unauthorized()

    if credentials is None or credentials.scheme.lower() != "bearer":
        raise _unauthorized()

    # Constant time, so a wrong token cannot be recovered a byte at a time from
    # response timing. Compared as bytes rather than str: compare_digest raises
    # TypeError on non-ASCII text, and a 500 from a hostile header would be its
    # own signal.
    presented = credentials.credentials.encode("utf-8")
    if not secrets.compare_digest(presented, expected.encode("utf-8")):
        raise _unauthorized()
