from __future__ import annotations

import html
import ipaddress
import json
import socket
from html.parser import HTMLParser
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlparse
from urllib.request import HTTPRedirectHandler, Request, build_opener

from sanitize import sanitize_title

MAX_HTML = 512 * 1024
MAX_JSON = 256 * 1024

def host_is_private(host: str) -> bool:
    try:
        infos = socket.getaddrinfo(host, None)
    except OSError:
        return True
    for info in infos:
        try:
            ip = ipaddress.ip_address(info[4][0])
        except ValueError:
            return True
        if (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_reserved
            or ip.is_multicast
        ):
            return True
    return False

def _get(url: str, limit: int, timeout: float, allow_private: bool = False) -> bytes:
    req = Request(
        url,
        headers={
            "User-Agent": "NitelyPreview/1.0",
            "Accept": "text/html,application/json;q=0.9,*/*;q=0.8",
        },
    )
    opener = build_opener(RedirectGuard(allow_private))
    with opener.open(req, timeout=timeout) as response:
        return response.read(limit + 1)

class RedirectGuard(HTTPRedirectHandler):

    def __init__(self, allow_private: bool) -> None:
        self.allow_private = allow_private
        super().__init__()

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        if not _usable(newurl, self.allow_private):
            raise URLError(f"refusing redirect to {newurl}")
        return super().redirect_request(req, fp, code, msg, headers, newurl)

class _PreviewParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.oembed: str | None = None
        self.title = ""
        self._in_title = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        if tag == "link" and not self.oembed:
            rel = (values.get("rel") or "").lower().split()
            kind = (values.get("type") or "").lower()
            href = values.get("href")
            if "alternate" in rel and "json+oembed" in kind and href:
                self.oembed = href
        elif tag == "title":
            self._in_title = True

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)

    def handle_endtag(self, tag: str) -> None:
        if tag == "title":
            self._in_title = False

    def handle_data(self, data: str) -> None:
        if self._in_title:
            self.title += data

def _usable(url: str, allow_private: bool) -> bool:
    parsed = urlparse(url)
    if parsed.scheme not in ("http", "https") or not parsed.netloc:
        return False
    if parsed.username or parsed.password:
        return False
    if not allow_private and host_is_private(parsed.hostname or ""):
        return False
    return True

def fetch_preview(url: str, allow_private: bool = False, timeout: float = 6) -> str:
    if not _usable(url, allow_private):
        return ""

    try:
        raw = _get(url, MAX_HTML, timeout, allow_private)
    except (HTTPError, URLError, TimeoutError, OSError, ValueError):
        return ""
    if len(raw) > MAX_HTML:
        return ""

    parser = _PreviewParser()
    parser.feed(raw.decode("utf-8", errors="replace"))
    parser.close()

    if parser.oembed:
        oembed_url = urljoin(url, parser.oembed)
        if _usable(oembed_url, allow_private):
            try:
                payload = json.loads(
                    _get(oembed_url, MAX_JSON, timeout, allow_private).decode("utf-8", errors="replace")
                )
            except (HTTPError, URLError, TimeoutError, OSError, ValueError):
                payload = None
            if isinstance(payload, dict):
                fragment = payload.get("html")
                if isinstance(fragment, str):
                    clean = sanitize_title(fragment)
                    if clean:
                        return clean

    title = (parser.title or "").strip() or urlparse(url).netloc
    return sanitize_title(
        f'<a href="{html.escape(url, quote=True)}">{html.escape(title)}</a>'
    )
