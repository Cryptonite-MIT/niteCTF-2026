from __future__ import annotations

import html
from html.parser import HTMLParser

MAX_TITLE = 2000
ALLOWED_ATTRS = {"href", "class", "rel", "target", "title"}

def _safe_attr(name: str, value: str) -> str | None:
    value = value.strip()
    if name == "href":
        if value.startswith("//"):
            return "#"
        if value.startswith(("/", "#", "http://", "https://")):
            return value
        return "#"
    if name == "target":
        return "_blank" if value in ("_blank", "_self") else None
    return value

class _TitleParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.out: list[str] = []
        self.open_a = False
        self.seen_a = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag != "a" or self.seen_a:
            return
        clean: list[str] = []
        for name, value in attrs:
            if value is None or name not in ALLOWED_ATTRS:
                continue
            safe = _safe_attr(name, value)
            if safe is None:
                continue
            clean.append(f'{name}="{html.escape(safe, quote=True)}"')
        self.out.append("<a" + (" " + " ".join(clean) if clean else "") + ">")
        self.open_a = True
        self.seen_a = True

    def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        self.handle_starttag(tag, attrs)
        if self.open_a:
            self.out.append("</a>")
            self.open_a = False

    def handle_endtag(self, tag: str) -> None:
        if tag == "a" and self.open_a:
            self.out.append("</a>")
            self.open_a = False

    def handle_data(self, data: str) -> None:
        self.out.append(html.escape(data))

    def handle_comment(self, data: str) -> None:
        return

def sanitize_title(raw: str | None) -> str:
    raw = (raw or "")[:MAX_TITLE]
    parser = _TitleParser()
    parser.feed(raw)
    parser.close()
    if parser.open_a:
        parser.out.append("</a>")
    return "".join(parser.out).strip()
