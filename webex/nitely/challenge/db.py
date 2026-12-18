from __future__ import annotations

import sqlite3
from pathlib import Path

from flask import current_app, g


def _connect():
    connection = sqlite3.connect(current_app.config["DATABASE"], timeout=30)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    connection.execute("PRAGMA journal_mode = WAL")
    connection.execute("PRAGMA busy_timeout = 5000")
    connection.execute("PRAGMA synchronous = NORMAL")
    return connection


def get_db():
    if "db" not in g:
        g.db = _connect()
    return g.db


def close_db(_exc: BaseException | None = None) -> None:
    db = g.pop("db", None)
    if db is not None:
        db.close()


def init_db(app) -> None:
    conn = sqlite3.connect(app.config["DATABASE"])
    try:
        conn.executescript(Path(app.root_path, "schema.sql").read_text(encoding="utf-8"))
        conn.execute("PRAGMA journal_mode = WAL")
        conn.commit()
    finally:
        conn.close()


def seed_defaults(app) -> None:
    with app.app_context():
        db = get_db()

        owner = db.execute(
            "SELECT id FROM users WHERE username = ?", ("anonymous",)
        ).fetchone()
        if owner is None:
            try:
                db.execute(
                    "INSERT INTO users (username, password_hash) VALUES (?, ?)",
                    ("anonymous", "!"),
                )
            except sqlite3.IntegrityError:
                pass

        count = db.execute("SELECT COUNT(*) AS n FROM private_links").fetchone()["n"]
        if count == 0:
            db.execute(
                "INSERT OR IGNORE INTO private_links (label, value) VALUES (?, ?)",
                ("Production deploy key", app.config["FLAG"]),
            )
            db.execute(
                "INSERT OR IGNORE INTO private_links (label, value) VALUES (?, ?)",
                ("Review queue endpoint", "https://vault.internal/nitely/review-queue"),
            )

        db.commit()


def init_app(app) -> None:
    app.teardown_appcontext(close_db)
