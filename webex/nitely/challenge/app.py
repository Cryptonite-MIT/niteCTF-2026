from __future__ import annotations

import hmac
import json
import os
import secrets
import threading
import time
from functools import wraps
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, build_opener, urlopen

from flask import (
    Flask,
    Response,
    abort,
    current_app,
    flash,
    jsonify,
    make_response,
    redirect,
    render_template,
    request,
    session,
    url_for,
)
from itsdangerous import BadSignature, URLSafeSerializer
from werkzeug.exceptions import HTTPException

import db
from preview import RedirectGuard, fetch_preview, host_is_private

BASE_DIR = Path(__file__).resolve().parent
PROXY_MAX = 2 * 1024 * 1024
PROXY_TIMEOUT = 6
ANONYMOUS = "anonymous"

SLUG_PHRASES = (
    "secure-login",
    "verify-account",
    "password-reset",
    "urgent-invoice",
    "unclaimed-prize",
    "free-gift-card",
    "crypto-wallet",
    "photo-viewer",
    "flash-update",
    "account-alert",
    "delivery-failed",
    "tax-refund",
    "webcam-driver",
    "install-now",
    "open-attachment",
    "bank-statement",
)
SLUG_EXTENSIONS = (
    ".exe",
    ".scr",
    ".cmd",
    ".bat",
    ".dll",
    ".zip",
    ".pdf.exe",
    ".html",
    ".php",
    ".pl",
)

def create_app(test_config: dict | None = None) -> Flask:
    app = Flask(__name__)
    public_origin = os.environ.get("PUBLIC_ORIGIN", "").rstrip("/")
    app.config.from_mapping(
        SECRET_KEY=os.environ.get("SECRET_KEY") or secrets.token_hex(32),
        DATABASE=os.environ.get("DATABASE", str(BASE_DIR / "nitely.sqlite3")),
        FLAG=os.environ.get("FLAG", ""),
        MOD_TOKEN=os.environ.get("MOD_TOKEN", ""),
        PUBLIC_ORIGIN=public_origin,
        BOT_URL=os.environ.get("BOT_URL", "").rstrip("/"),
        BOT_API_TOKEN=os.environ.get("BOT_API_TOKEN", ""),
        MAX_CONTENT_LENGTH=1_000_000,
        SESSION_COOKIE_HTTPONLY=True,
        SESSION_COOKIE_SAMESITE="Lax",
        SESSION_COOKIE_SECURE=public_origin.startswith("https://"),
        SEND_FILE_MAX_AGE_DEFAULT=0,
        PROXY_ALLOW_PRIVATE=os.environ.get("PROXY_ALLOW_PRIVATE") == "1",
    )
    if test_config:
        app.config.update(test_config)

    db.init_app(app)
    db.init_db(app)
    db.seed_defaults(app)

    def dispatch_review() -> None:
        base = app.config["PUBLIC_ORIGIN"]
        bot_url = app.config["BOT_URL"]
        token = app.config["BOT_API_TOKEN"]
        if not (base and bot_url and token):
            return
        payload = json.dumps({"base_url": base, "review_all": True}).encode("utf-8")
        req = Request(
            f"{bot_url}/jobs",
            data=payload,
            method="POST",
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
            },
        )
        try:
            with urlopen(req, timeout=2):
                pass
        except (HTTPError, URLError, TimeoutError, OSError) as exc:
            app.logger.warning("review dispatch failed: %s", exc)

    if app.config["PUBLIC_ORIGIN"] and app.config["BOT_URL"] and app.config["BOT_API_TOKEN"]:
        def sweep() -> None:
            time.sleep(1.5)
            with app.app_context():
                dispatch_review()

        threading.Thread(target=sweep, daemon=True).start()

    @app.context_processor
    def inject_globals() -> dict:
        return {"is_mod": bool(session.get("mod"))}

    def mod_required(view):
        @wraps(view)
        def wrapped(*args, **kwargs):
            if not session.get("mod"):
                abort(403)
            return view(*args, **kwargs)

        return wrapped

    def owner_id() -> int:
        database = db.get_db()
        row = database.execute(
            "SELECT id FROM users WHERE username = ?", (ANONYMOUS,)
        ).fetchone()
        if row is None:
            cur = database.execute(
                "INSERT INTO users (username, password_hash) VALUES (?, ?)",
                (ANONYMOUS, "!"),
            )
            database.commit()
            return cur.lastrowid
        return row["id"]

    def signed(link_id: int) -> str:
        return URLSafeSerializer(
            current_app.config["SECRET_KEY"], salt="submitted"
        ).dumps(link_id)

    def verify_signature(link_id: int, token: str) -> bool:
        try:
            value = URLSafeSerializer(
                current_app.config["SECRET_KEY"], salt="submitted"
            ).loads(token)
        except BadSignature:
            return False
        return value == link_id

    def new_slug() -> str:
        while True:
            slug = (
                f"{secrets.choice(SLUG_PHRASES)}_"
                f"{secrets.token_hex(3)}"
                f"{secrets.choice(SLUG_EXTENSIONS)}"
            )
            row = db.get_db().execute(
                "SELECT 1 FROM links WHERE slug = ?", (slug,)
            ).fetchone()
            if row is None:
                return slug

    def safe_destination(value: str) -> str | None:
        value = (value or "").strip()
        if not value or len(value) > 2000:
            return None
        parsed = urlparse(value)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            return None
        return value

    @app.get("/")
    def index():
        return render_template("index.html")

    @app.get("/healthz")
    def healthz():
        resp = jsonify(ok=True)
        resp.headers["Cache-Control"] = "no-store"
        return resp

    @app.post("/links")
    def create_link():
        title = request.form.get("title", "").strip()[:200]
        destination = safe_destination(request.form.get("destination", ""))
        if destination is None:
            flash("Destination must be an http:// or https:// URL.", "error")
            return redirect(url_for("index"))
        if not title:
            title = urlparse(destination).netloc

        preview_html = fetch_preview(
            destination,
            allow_private=current_app.config["PROXY_ALLOW_PRIVATE"],
            timeout=PROXY_TIMEOUT,
        )
        slug = new_slug()
        database = db.get_db()
        cur = database.execute(
            """
            INSERT INTO links
              (user_id, slug, title, destination, preview_html, status)
            VALUES (?, ?, ?, ?, ?, 'pending')
            """,
            (owner_id(), slug, title, destination, preview_html),
        )
        database.commit()
        link_id = cur.lastrowid
        dispatch_review()
        return redirect(url_for("submitted", link_id=link_id, k=signed(link_id)))

    @app.get("/submitted/<int:link_id>")
    def submitted(link_id: int):
        if not verify_signature(link_id, request.args.get("k", "")):
            abort(404)
        link = db.get_db().execute(
            "SELECT * FROM links WHERE id = ?", (link_id,)
        ).fetchone()
        if link is None:
            abort(404)
        return render_template("submitted.html", link=link)

    @app.get("/submitted/<int:link_id>/status")
    def submitted_status(link_id: int):
        if not verify_signature(link_id, request.args.get("k", "")):
            abort(404)
        link = db.get_db().execute(
            "SELECT status FROM links WHERE id = ?", (link_id,)
        ).fetchone()
        if link is None:
            abort(404)
        resp = jsonify(status=link["status"])
        resp.headers["Cache-Control"] = "no-store"
        return resp

    @app.get("/l/<slug>")
    def public_link(slug: str):
        database = db.get_db()
        link = database.execute(
            "SELECT id, destination FROM links WHERE slug = ? AND status = 'approved'",
            (slug,),
        ).fetchone()
        if link is None:
            abort(404)
        database.execute(
            "UPDATE links SET clicks = clicks + 1 WHERE id = ?", (link["id"],)
        )
        database.commit()
        return redirect(link["destination"], code=302)

    @app.get("/mod/<token>")
    def mod_entry(token: str):
        expected = current_app.config["MOD_TOKEN"]
        if not expected or not hmac.compare_digest(expected, token):
            abort(404)
        session["mod"] = True
        return redirect(url_for("index"))

    @app.get("/preview.js")
    def preview_runtime():
        source = (BASE_DIR / "workers" / "preview.js").read_text(encoding="utf-8")
        return Response(
            source,
            mimetype="text/javascript",
            headers={"Cache-Control": "no-cache"},
        )

    @app.get("/proxy")
    def proxy():
        target = request.args.get("url", "").strip()
        parsed = urlparse(target)
        if parsed.scheme not in ("http", "https") or not parsed.netloc:
            abort(400)
        if not current_app.config["PROXY_ALLOW_PRIVATE"]:
            if host_is_private(parsed.hostname or ""):
                abort(403)

        req = Request(
            target,
            headers={
                "User-Agent": "NitelyPreview/1.0",
                "Accept": "*/*",
            },
        )
        try:
            with build_opener(
                RedirectGuard(current_app.config["PROXY_ALLOW_PRIVATE"])
            ).open(req, timeout=PROXY_TIMEOUT) as upstream:
                content_type = upstream.headers.get(
                    "Content-Type", "application/octet-stream"
                )
                data = upstream.read(PROXY_MAX + 1)
        except (HTTPError, URLError, TimeoutError, OSError):
            abort(502)
        if len(data) > PROXY_MAX:
            abort(502)
        resp = Response(data, content_type=content_type)
        resp.headers["Cache-Control"] = "public, max-age=300"
        resp.headers["X-Content-Type-Options"] = "nosniff"
        return resp

    @app.get("/admin/next")
    @mod_required
    def next_review():
        row = db.get_db().execute(
            "SELECT id FROM links WHERE status = 'pending' ORDER BY id ASC LIMIT 1"
        ).fetchone()
        if row is None:
            return ("", 204)
        resp = redirect(
            url_for("submitted", link_id=row["id"], k=signed(row["id"]))
        )
        resp.headers["Cache-Control"] = "no-store"
        return resp

    @app.get("/admin/links/<int:link_id>")
    @mod_required
    def review_link(link_id: int):
        row = db.get_db().execute(
            "SELECT id FROM links WHERE id = ?", (link_id,)
        ).fetchone()
        if row is None:
            abort(404)
        resp = redirect(
            url_for("submitted", link_id=link_id, k=signed(link_id))
        )
        resp.headers["Cache-Control"] = "no-store"
        return resp

    @app.post("/admin/links/<int:link_id>/<action>")
    @mod_required
    def moderate(link_id: int, action: str):
        if action not in ("approve", "remove"):
            abort(404)
        status = "approved" if action == "approve" else "removed"
        database = db.get_db()
        database.execute(
            "UPDATE links SET status = ? WHERE id = ?", (status, link_id)
        )
        database.commit()
        return ("", 204)

    @app.get("/internal/review")
    @mod_required
    def internal_review():
        links = db.get_db().execute(
            "SELECT * FROM private_links ORDER BY id"
        ).fetchall()
        resp = make_response(render_template("internal_review.html", links=links))
        resp.headers["Cache-Control"] = "no-store"
        resp.headers["Cross-Origin-Opener-Policy"] = "noopener-allow-popups"
        resp.headers["Content-Security-Policy"] = (
            "default-src 'none'; style-src 'self'; font-src 'self'; "
            "frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
        )
        return resp

    @app.after_request
    def security_headers(resp: Response) -> Response:
        resp.headers.setdefault("X-Content-Type-Options", "nosniff")
        resp.headers.setdefault("Referrer-Policy", "no-referrer")
        resp.headers.setdefault("X-Frame-Options", "DENY")
        if resp.mimetype == "text/html":
            resp.headers.setdefault(
                "Content-Security-Policy",
                "default-src 'self'; script-src 'self'; style-src 'self'; "
                "img-src 'self' data:; connect-src 'self'; worker-src 'self'; "
                "frame-ancestors 'none'; base-uri 'none'; form-action 'self'",
            )
            resp.headers.setdefault("Cross-Origin-Opener-Policy", "same-origin")
            resp.headers.setdefault("Cache-Control", "no-store")
        return resp

    @app.errorhandler(HTTPException)
    def http_error(error: HTTPException):
        return (
            render_template(
                "error.html",
                code=error.code,
                message=error.description or "Something went wrong.",
            ),
            error.code,
        )

    return app

if __name__ == "__main__":
    application = create_app()
    application.run(
        host="0.0.0.0",
        port=int(os.environ.get("PORT", "8001")),
        debug=False,
        threaded=True,
    )
