"""
Verification suite for the gateway -> AI service credential (technical debt SEC-10).

WHAT IT VALIDATES
    That the AI service refuses every caller that cannot present the shared
    gateway secret, and that it refuses them the same way regardless of why.

    Before SEC-10 this service authenticated nothing. None of its eight routers
    declared a dependency, a security scheme or middleware, so anything able to
    open a socket to port 8000 could spend model time, submit arbitrary text for
    summarization, and read whatever a crafted `filters` object reached in
    Qdrant. Per-student isolation is enforced by the gateway choosing those
    filters; an unauthenticated caller chooses its own.

HOW IT IS ASSERTED
    Over HTTP, against the real application, through Starlette's TestClient. No
    part of the authentication path is stubbed or monkeypatched -- the requests
    below traverse the same dependency the running service uses, and a route that
    lost its dependency answers 422 or 200 here instead of 401.

    The one value that IS substituted is the configured secret itself, replaced
    with a per-run generated one and restored from a `finally`. The deployed
    token is never compared or printed, and no assertion depends on its value.

    Section 3 enumerates the application's own route table rather than a list
    written here, so a router added later without the dependency fails this suite
    instead of shipping open.

WHAT IT DELIBERATELY DOES NOT COVER
    Whether the gateway sends the header. That is the other half of the same
    boundary and is asserted in `backend/test_gateway_auth.js`, where the client
    lives.

    Authorization. This credential proves the caller is the gateway; it says
    nothing about which student the request is for. `filters.userId` remains
    required by chat.py on top of it, and `test_chat_filters.py` owns that.

WHICH PUBLIC APIS IT PROTECTS
    app.security:  require_gateway_token
    app.main:      the protected router surface, and the two open probes

WHEN TO RUN IT
    After changing app/security.py, or adding, removing or re-mounting a router
    in app/main.py. Needs no Qdrant, no Ollama and no network.

    Run from the ai-service directory:  python test_gateway_auth.py
    Exits 0 when everything passes, 1 otherwise.
"""

import ast
import re
import secrets
import sys

from fastapi.routing import APIRoute
from fastapi.testclient import TestClient

from app.config.llm_settings import llm_settings
from app.main import app

FAILS = []


def check(name, cond, extra=""):
    print(("  PASS  " if cond else "  FAIL  ") + name + (f"  [{extra}]" if extra and not cond else ""))
    if not cond:
        FAILS.append(name)


# A value that exists only for this process. The deployed secret is never used as
# a test input, so nothing here can leak it and no assertion depends on it.
TEST_TOKEN = secrets.token_hex(32)

client = TestClient(app)

# One protected route stands in for the surface in sections 1, 2 and 5. Its body
# schema requires two fields, so an empty body is refused at validation -- which
# is what makes 422 a usable signal for "the credential was accepted" without
# invoking a language model.
PROBE = "/api/v1/summary/generate"


def post(path, token=None, raw_authorization=None, body=None):
    headers = {}
    if raw_authorization is not None:
        headers["Authorization"] = raw_authorization
    elif token is not None:
        headers["Authorization"] = f"Bearer {token}"
    return client.post(path, json=body if body is not None else {}, headers=headers)


def main():
    print("\nSEC-10 - the AI service authenticates the gateway\n")

    llm_settings.GATEWAY_SERVICE_TOKEN = TEST_TOKEN

    # -----------------------------------------------------------------------
    print("1. A caller without the shared secret is refused")

    no_header = post(PROBE)
    check("no Authorization header -> 401", no_header.status_code == 401, str(no_header.status_code))

    for label, header in [
        ("the bare token with no scheme", TEST_TOKEN),
        ("an empty header", ""),
        ("the Basic scheme", "Basic " + TEST_TOKEN),
        ("Bearer with nothing after it", "Bearer"),
        ("Bearer with an empty credential", "Bearer "),
        ("the scheme spelled without a space", "Bearer" + TEST_TOKEN),
        ("two schemes at once", f"Bearer {TEST_TOKEN}, Basic {TEST_TOKEN}"),
    ]:
        status = post(PROBE, raw_authorization=header).status_code
        check(f"malformed: {label} -> 401", status == 401, str(status))

    for label, wrong in [
        ("an unrelated token", secrets.token_hex(32)),
        ("the right length, one byte different",
         TEST_TOKEN[:-1] + ("0" if TEST_TOKEN[-1] != "0" else "1")),
        ("a correct prefix, truncated", TEST_TOKEN[:-1]),
        ("the correct token with a trailing space", TEST_TOKEN + " "),
        ("the correct token in the other case", TEST_TOKEN.upper()),
        ("the empty string", ""),
    ]:
        status = post(PROBE, token=wrong).status_code
        check(f"wrong token: {label} -> 401", status == 401, str(status))

    # -----------------------------------------------------------------------
    print("\n2. The correct secret is accepted, and an unset one is not")

    accepted = post(PROBE, token=TEST_TOKEN)
    check("the correct token is not refused", accepted.status_code != 401, str(accepted.status_code))
    # 422 is body validation, which runs only once the dependency has passed.
    # Asserting the exact code rather than "not 401" stops a 500 from a broken
    # dependency reading as success.
    check("the correct token reaches request validation (422)",
          accepted.status_code == 422, str(accepted.status_code))

    # -----------------------------------------------------------------------
    # Fail closed. A service with no secret configured refuses everything,
    # including a caller presenting what used to be the right value.
    for label, unset in [("None", None), ("the empty string", "")]:
        llm_settings.GATEWAY_SERVICE_TOKEN = unset
        with_token = post(PROBE, token=TEST_TOKEN).status_code
        without = post(PROBE).status_code
        check(f"configured token is {label}: the right token is still refused",
              with_token == 401, str(with_token))
        check(f"configured token is {label}: no header is refused", without == 401, str(without))
    llm_settings.GATEWAY_SERVICE_TOKEN = TEST_TOKEN

    # -----------------------------------------------------------------------
    print("\n3. Every API route enforces it, including ones added later")

    api_routes = [r for r in app.routes if isinstance(r, APIRoute) and r.path.startswith("/api/")]
    check("the application actually mounts API routes", len(api_routes) >= 10, str(len(api_routes)))

    unprotected = []
    for route in sorted(api_routes, key=lambda r: r.path):
        path = re.sub(r"\{[^}]+\}", "probe", route.path)
        method = sorted(route.methods - {"HEAD", "OPTIONS"})[0]
        response = client.request(method, path, json={})
        if response.status_code != 401:
            unprotected.append(f"{method} {route.path} -> {response.status_code}")

    check(f"all {len(api_routes)} API routes refuse an unauthenticated caller",
          not unprotected, "; ".join(unprotected))

    # -----------------------------------------------------------------------
    print("\n4. The liveness probes stay open")

    # AI-7 made /ready truthful, so it answers 503 when Qdrant is unreachable --
    # which it is whenever this suite runs without the stack up. The property
    # SEC-10 protects is that these probes are NOT behind the credential, so the
    # assertion is "never 401", not "always 200". Pinning 200 would have meant
    # readiness could never report a real outage without failing a security test.
    for probe in ["/health", "/ready"]:
        response = client.get(probe)
        check(f"GET {probe} is not gated by the service token",
              response.status_code != 401, str(response.status_code))
        check(f"GET {probe} still returns its status literal",
              "status" in response.json(), response.text[:80])

    # Liveness specifically must stay cheap and unconditional: it is the
    # container healthcheck, and it must not fail because a peer is down.
    liveness = client.get("/health")
    check("GET /health answers 200 regardless of dependency state",
          liveness.status_code == 200, str(liveness.status_code))

    # -----------------------------------------------------------------------
    print("\n5. A refusal reveals nothing about why")

    refusals = {
        "no header": post(PROBE),
        "malformed": post(PROBE, raw_authorization="Basic x"),
        "wrong token": post(PROBE, token=secrets.token_hex(32)),
    }
    llm_settings.GATEWAY_SERVICE_TOKEN = None
    refusals["unconfigured server"] = post(PROBE, token=TEST_TOKEN)
    llm_settings.GATEWAY_SERVICE_TOKEN = TEST_TOKEN

    bodies = {label: response.text for label, response in refusals.items()}
    check("every refusal returns an identical body", len(set(bodies.values())) == 1,
          " | ".join(f"{k}={v}" for k, v in bodies.items()))
    check("the body follows the HTTPException convention",
          all(r.json() == {"detail": "Not authenticated."} for r in refusals.values()),
          refusals["no header"].text)
    check("401 carries WWW-Authenticate: Bearer",
          all(r.headers.get("WWW-Authenticate") == "Bearer" for r in refusals.values()),
          str(refusals["no header"].headers.get("WWW-Authenticate")))

    # The configured secret, the presented one, the setting name, and anything
    # resembling a stack trace must all be absent. Checked against the generated
    # token, so a pass is a real absence and not an artefact of an unknown value.
    leaked = [
        label for label, text in bodies.items()
        if TEST_TOKEN in text or "GATEWAY_SERVICE_TOKEN" in text
        or "Traceback" in text or "security.py" in text
    ]
    check("no refusal leaks the token, the setting name, or a traceback", not leaked, ", ".join(leaked))

    for label, response in refusals.items():
        header_blob = " ".join(f"{k}: {v}" for k, v in response.headers.items())
        check(f"the {label} response headers carry no token", TEST_TOKEN not in header_blob)

    # -----------------------------------------------------------------------
    print("\n6. The comparison is constant time")

    # Read from the AST, not the text: a docstring or a comment mentioning
    # compare_digest cannot satisfy this, and a stray `==` in prose cannot fail it.
    with open("app/security.py", encoding="utf-8") as handle:
        tree = ast.parse(handle.read())
    function = next(n for n in ast.walk(tree)
                    if isinstance(n, ast.FunctionDef) and n.name == "require_gateway_token")

    calls = {ast.unparse(n.func) for n in ast.walk(function) if isinstance(n, ast.Call)}
    check("require_gateway_token calls secrets.compare_digest",
          "secrets.compare_digest" in calls, ", ".join(sorted(calls)))

    naive = [
        ast.unparse(n) for n in ast.walk(function)
        if isinstance(n, ast.Compare)
        and any(isinstance(op, (ast.Eq, ast.NotEq)) for op in n.ops)
        and "credentials.credentials" in ast.unparse(n)
    ]
    check("the presented credential is never compared with == or !=", not naive, "; ".join(naive))

    print("\n" + "=" * 60)
    print(f"RESULT: {'ALL PASSED' if not FAILS else str(len(FAILS)) + ' FAILED: ' + ', '.join(FAILS)}")
    return 1 if FAILS else 0


if __name__ == "__main__":
    configured = llm_settings.GATEWAY_SERVICE_TOKEN
    try:
        code = main()
    finally:
        # Restore whatever the process started with, on every path. This suite
        # rewrites a live setting, and a run that failed part way through must not
        # leave the substituted value behind for anything importing afterwards.
        llm_settings.GATEWAY_SERVICE_TOKEN = configured
    sys.exit(code)
