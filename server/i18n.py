"""Shared page and browser messages; game and API identifiers stay canonical."""

import json
import re
from http.cookies import SimpleCookie
from pathlib import Path

from starlette.responses import RedirectResponse, Response

LOCALES = ("en", "zh")
COOKIE = "legend_language"
DIRECTORY = Path(__file__).with_name("locales")


def catalog(locale):
    return json.loads((DIRECTORY / f"{locale}.json").read_text(encoding="utf-8"))


def translate(messages, key, *values):
    text = messages.get(str(key), str(key))
    return re.sub(
        r"\{(\d+)\}",
        lambda m: str(values[int(m[1])]) if int(m[1]) < len(values) else m[0],
        text,
    )


def is_page(path):
    return bool(
        re.fullmatch(
            r"/(?:|games|matches|rating|chat|login|register|profile|upload|admin|gomoku|tictactoe|connect4|snake|msnake|tank|yahtzee|injoker|catking|profile/[^/]+|bot/[^/]+(?:/new-version)?|bots/[^/]+/new-version|match/[^/]+)",
            path,
        )
    )


def page_url(path, locale=None):
    return path


def _cookie_locale(headers):
    cookie = SimpleCookie()
    try:
        cookie.load(headers.get(b"cookie", b"").decode("latin-1"))
    except Exception:
        return None
    value = cookie[COOKIE].value if COOKIE in cookie else None
    return value if value in LOCALES else None


def _accept_locale(headers):
    raw = headers.get(b"accept-language", b"").decode("latin-1")
    for part in raw.split(","):
        tag = part.split(";", 1)[0].strip().lower()
        if tag.startswith("zh"):
            return "zh"
        if tag.startswith("en"):
            return "en"
    return "en"


def _set_locale_cookie(cookie_header_name, locale, secure_cookie):
    cookie = SimpleCookie()
    cookie[COOKIE] = locale
    cookie[COOKIE]["path"] = "/"
    cookie[COOKIE]["max-age"] = 31536000
    cookie[COOKIE]["samesite"] = "Lax"
    cookie[COOKIE]["httponly"] = True
    if secure_cookie:
        cookie[COOKIE]["secure"] = True
    return cookie.output(header="").strip().encode()


class LocaleMiddleware:
    def __init__(self, app, secure_cookie=False):
        self.app = app
        self.secure_cookie = secure_cookie

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http":
            return await self.app(scope, receive, send)
        path = scope["path"]
        first, _, rest = path.lstrip("/").partition("/")
        explicit = first if first in LOCALES else None
        headers = dict(scope["headers"])
        if explicit:
            bare = "/" + rest
            if bare.startswith(("/api/", "/static/")) or bare in ("/api", "/static"):
                return await Response(status_code=404)(scope, receive, send)
            raw_path = scope.get("raw_path", path.encode())
            bare_raw = raw_path[len(explicit) + 1 :] or b"/"
            if scope["method"] in ("GET", "HEAD") and is_page(bare):
                query = scope.get("query_string", b"").decode("ascii")
                target = bare_raw.decode("ascii") + ("?" + query if query else "")
                return await RedirectResponse(
                    target,
                    status_code=302,
                    headers={
                        "Cache-Control": "no-store",
                        "Set-Cookie": _set_locale_cookie(
                            COOKIE, explicit, self.secure_cookie
                        ).decode("latin-1"),
                    },
                )(scope, receive, send)
            scope = dict(scope)
            scope["path"] = bare
            scope["raw_path"] = bare_raw
            locale = explicit
        else:
            locale = _cookie_locale(headers) or _accept_locale(headers)
        scope = dict(scope)
        scope["state"] = dict(scope.get("state", {}), locale=locale)

        async def localized_send(message):
            if message["type"] == "http.response.start":
                resp_headers = []
                html = False
                vary_values = []
                for name, value in message.get("headers", []):
                    lower = name.lower()
                    if lower == b"content-type" and b"text/html" in value:
                        html = True
                    if lower == b"vary":
                        vary_values.extend(
                            item.strip() for item in value.split(b",") if item.strip()
                        )
                        continue
                    resp_headers.append((name, value))
                if html:
                    resp_headers.append((b"content-language", locale.encode()))
                    for item in (b"Cookie", b"Accept-Language"):
                        if all(v.lower() != item.lower() for v in vary_values):
                            vary_values.append(item)
                    if explicit:
                        resp_headers.append(
                            (
                                b"set-cookie",
                                _set_locale_cookie(COOKIE, explicit, self.secure_cookie),
                            )
                        )
                if vary_values:
                    resp_headers.append((b"vary", b", ".join(vary_values)))
                message = dict(message, headers=resp_headers)
            await send(message)

        await self.app(scope, receive, localized_send)
