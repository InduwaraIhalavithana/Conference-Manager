"""The cookies v3 uses. Tokens live only in httpOnly cookies, so page scripts can never read them."""

import secrets
from datetime import UTC, datetime

from fastapi import Request, Response

from app.core.settings import get_settings
from app.core.tokens import new_csrf_token

ACCESS = "cm_access"
REFRESH = "cm_refresh"
# Readable by the web app, which copies it into the X-CSRF-Token header on every mutation (double submit).
CSRF = "cm_csrf"
CSRF_HEADER = "x-csrf-token"
# Not a secret: "organizer" or "admin", readable by page scripts so the header can show the account menu (or
# "Sign in") without asking the API on every page. It grants nothing; the httpOnly tokens do.
WHO = "cm_who"
# "This browser has signed in to the account before": it only gets its own sign-in attempt allowance, so it
# stays after signing out. One per kind of account.
DEVICE = "cm_device_"
DEVICE_MAX_AGE = 60 * 60 * 24 * 365


def _max_age(expires_at: datetime) -> int:
    return max(0, int((expires_at - datetime.now(UTC)).total_seconds()))


def set_session(
    response: Response,
    *,
    access: str,
    access_expires: datetime,
    refresh: str | None,
    refresh_expires: datetime,
    who: str,
) -> None:
    secure = get_settings().cookie_secure
    response.set_cookie(
        ACCESS, access, max_age=_max_age(access_expires), httponly=True, secure=secure, samesite="lax", path="/"
    )
    if refresh is not None:
        response.set_cookie(
            REFRESH, refresh, max_age=_max_age(refresh_expires), httponly=True, secure=secure, samesite="lax", path="/"
        )
    response.set_cookie(
        WHO, who, max_age=_max_age(refresh_expires), httponly=False, secure=secure, samesite="lax", path="/"
    )


def set_device(response: Response, subject_type: str, value: str) -> None:
    response.set_cookie(
        DEVICE + subject_type,
        value,
        max_age=DEVICE_MAX_AGE,
        httponly=True,
        secure=get_settings().cookie_secure,
        samesite="lax",
        path="/",
    )


def clear_session(response: Response) -> None:
    secure = get_settings().cookie_secure
    for name in (ACCESS, REFRESH):
        response.delete_cookie(name, httponly=True, secure=secure, samesite="lax", path="/")
    response.delete_cookie(WHO, httponly=False, secure=secure, samesite="lax", path="/")


def ensure_csrf(request: Request, response: Response) -> str:
    """The request's CSRF token, setting a new cookie when it has none."""
    token = request.cookies.get(CSRF)
    if not token:
        token = new_csrf_token()
        response.set_cookie(
            CSRF,
            token,
            max_age=60 * 60 * 24 * 30,
            httponly=False,
            secure=get_settings().cookie_secure,
            samesite="lax",
            path="/",
        )
    return token


def csrf_ok(request: Request) -> bool:
    cookie = request.cookies.get(CSRF)
    header = request.headers.get(CSRF_HEADER)
    return bool(cookie and header and secrets.compare_digest(cookie, header))


def client_ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"
