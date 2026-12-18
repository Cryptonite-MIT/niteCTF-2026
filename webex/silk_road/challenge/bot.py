import os
import re
import threading

from flask import Flask, jsonify, request
from playwright.sync_api import sync_playwright

ADMIN_TOKEN = os.environ["ADMIN_TOKEN"]

PUBLIC_URL = os.getenv(
    "PUBLIC_URL",
    "http://127.0.0.1:8080"
).rstrip("/")

TICKET_PATTERN = re.compile(r"^[a-f0-9]{16}$")

PAGE_TIMEOUT = 15000
REVIEW_DURATION = 3000
MAX_ACTIVE_BOTS = int(os.getenv("MAX_ACTIVE_BOTS", "2"))

app = Flask(__name__)

active_reviews = 0
active_lock = threading.Lock()


def review_document(ticket):
    url = f"{PUBLIC_URL}/view/{ticket}"

    with sync_playwright() as playwright:

        browser = playwright.chromium.launch(
            headless=True,
            args=["--disable-dev-shm-usage"]
        )

        try:
            context = browser.new_context(
                viewport={
                    "width": 1280,
                    "height": 720
                },
                accept_downloads=False,
                service_workers="block"
            )

            try:

                context.add_cookies([{
                    "name": "admin_session",
                    "value": ADMIN_TOKEN,
                    "url": PUBLIC_URL,
                    "httpOnly": True,
                    "sameSite": "Lax"
                }])

                page = context.new_page()

                def check_navigation(route):
                    nav_request = route.request

                    if nav_request.is_navigation_request():
                        allowed_prefix = (
                            PUBLIC_URL + "/view/"
                        )

                        if not nav_request.url.startswith(
                            allowed_prefix
                        ):
                            route.abort()
                            return

                    route.continue_()

                page.route("**/*", check_navigation)

                page.goto(
                    url,
                    wait_until="load",
                    timeout=PAGE_TIMEOUT
                )

                page.wait_for_timeout(
                    REVIEW_DURATION
                )

            finally:
                context.close()

        finally:
            browser.close()


def run_review(ticket):
    global active_reviews

    try:
        review_document(ticket)
    finally:
        with active_lock:
            active_reviews -= 1


@app.post("/review")
def review():
    global active_reviews

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify(
            error="Expected JSON"
        ), 400

    ticket = data.get("ticket")

    if (
        not isinstance(ticket, str)
        or not TICKET_PATTERN.fullmatch(ticket)
    ):
        return jsonify(
            error="Invalid ticket"
        ), 400

    with active_lock:
        if active_reviews >= MAX_ACTIVE_BOTS:
            return jsonify(
                error="Reviewer is busy"
            ), 429

        active_reviews += 1

    thread = threading.Thread(
        target=run_review,
        args=(ticket,),
        daemon=True
    )
    thread.start()

    return jsonify(
        status="review_started",
        ticket=ticket
    ), 202


@app.get("/health")
def health():
    return jsonify(status="ok")


if __name__ == "__main__":
    app.run(host=os.getenv("BOT_HOST", "0.0.0.0"), port=7000)
