import os
import re
import time
import secrets
import threading
import json
import urllib.request
import urllib.error

from html import escape

from flask import (
    Flask,
    request,
    Response,
    jsonify
)

app = Flask(__name__)

FLAG = os.environ["FLAG"]
ADMIN_TOKEN = os.environ["ADMIN_TOKEN"]

BOT_URL = os.getenv("BOT_URL", "http://bot:7000").rstrip("/")

MAX_DOCUMENT_SIZE = 10000
AUDIT_COOLDOWN = 15

documents = {}

state_lock = threading.Lock()

TICKET_PATTERN = re.compile(r"^[a-f0-9]{16}$")

@app.get("/")
def index():
    return Response(
        """
        <!DOCTYPE html>
        <html lang="en">
        <head>
            <meta charset="UTF-8">
            <title>Silk Road Document Submission</title>
        </head>
        <body>
    <h1>Silk Road Document Submission</h1>
    <div class="card">
        <h2>Create Document</h2>

        <form id="document-form">
            <div>
                <input
                    id="title"
                    placeholder="Document title"
                    maxlength="100"
                    required
                >
            </div>
            
            <div>
                <textarea
                    id="content"
                    placeholder="Document content"
                    required
                ></textarea>
            </div>

            <button type="submit">
                Create Document
            </button>
        </form>

        <p id="result"></p>
    </div>
            <script>
                document.getElementById(
                    "document-form"
                ).addEventListener(
                    "submit",
                    async (event) => {
                        event.preventDefault();

                        const title =
                            document.getElementById(
                                "title"
                            ).value;

                        const content =
                            document.getElementById(
                                "content"
                            ).value;

                        const response = await fetch(
                            "/upload",
                            {
                                method: "POST",
                                headers: {
                                    "Content-Type":
                                        "application/json"
                                },
                                body: JSON.stringify({
                                    title,
                                    content
                                })
                            }
                        );

                        const data =
                            await response.json();

                        const result =
                            document.getElementById(
                                "result"
                            );

                        if (!response.ok) {
                            result.textContent =
                                data.error || "Error";
                            return;
                        }

                        const link =
                            document.createElement("a");

                        link.href = data.view_url;
                        link.textContent =
                            "View document";

                        result.replaceChildren(link);
                    }
                );
            </script>
        </body>
        </html>
        """,
        content_type="text/html; charset=utf-8"
    )

@app.post("/upload")
def upload():
    if not request.is_json:
        return jsonify(error="Expected JSON"), 400

    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify(
            error="Expected JSON"
        ), 400

    title = data.get("title")
    content = data.get("content")

    if not isinstance(title, str):
        return jsonify(
            error="Invalid title"
        ), 400

    if not isinstance(content, str):
        return jsonify(
            error="Invalid content"
        ), 400

    if not 1 <= len(title) <= 100:
        return jsonify(
            error="Invalid title length"
        ), 400

    if not 1 <= len(content) <= MAX_DOCUMENT_SIZE:
        return jsonify(
            error="Invalid document size"
        ), 400

    ticket = secrets.token_hex(8)

    with state_lock:
        documents[ticket] = {
            "title": title,
            "content": content,
            "created_at": time.time(),
            "last_audit": 0
        }

    return jsonify(
        ticket=ticket,
        view_url=f"/view/{ticket}"
    ), 201

@app.get("/view/<ticket>")
def view_document(ticket):
    if not TICKET_PATTERN.fullmatch(ticket):
        return "Invalid document ID", 404

    with state_lock:
        document = documents.get(ticket)

        if document is not None:
            document = dict(document)

    if document is None:
        return "Document not found", 404

    title = escape(document["title"])
    content = escape(document["content"])

    html = f"""
    <!DOCTYPE html>
    <html lang="en">
    <head>
        <meta charset="UTF-8">
        <title>Document</title>
    </head>
    <body>
        <h1>{title}</h1>

        <hr>

        <h3>Document Content</h3>
        <pre>{content}</pre>

        <button id="audit">
            Request Admin Review
        </button>

        <p id="status"></p>

        <script>
            document.getElementById(
                "audit"
            ).addEventListener(
                "click",
                async () => {{

                    const response = await fetch(
                        "/audit/{ticket}",
                        {{
                            method: "POST"
                        }}
                    );

                    const data =
                        await response.json();

                    document.getElementById(
                        "status"
                    ).textContent =
                        data.status ||
                        data.error ||
                        "Request failed";
                }}
            );
        </script>
    </body>
    </html>
    """

    return Response(
        html,
        content_type="text/html; charset=utf-8"
    )

@app.post("/preview")
def internal_preview():
    html = request.get_data()

    return Response(
        html,
        status=200,
        content_type="text/html; charset=utf-8"
    )

@app.get("/flag")
def admin_flag():
    supplied = request.cookies.get(
        "admin_session",
        ""
    )

    if not secrets.compare_digest(
        supplied,
        ADMIN_TOKEN
    ):
        return Response(
            "Forbidden",
            status=403,
            headers={
                "Cache-Control": "no-store"
            }
        )

    return Response(
        FLAG,
        status=200,
        content_type="text/plain",
        headers={
            "Cache-Control": "no-store",
            "X-Content-Type-Options": "nosniff"
        }
    )

@app.post("/audit/<ticket>")
def request_audit(ticket):
    if not TICKET_PATTERN.fullmatch(ticket):
        return jsonify(
            error="Invalid document ID"
        ), 404

    now = time.monotonic()

    with state_lock:
        document = documents.get(ticket)

        if document is None:
            return jsonify(
                error="Document not found"
            ), 404

        if (
            now - document["last_audit"]
            < AUDIT_COOLDOWN
        ):
            return jsonify(
                error="Please wait before retrying"
            ), 429

        try:
            req = urllib.request.Request(
                f"{BOT_URL}/review",
                data=json.dumps({"ticket": ticket}).encode(),
                headers={"Content-Type": "application/json"},
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=5) as resp:
                body = json.loads(resp.read().decode())

        except urllib.error.HTTPError as e:
            try:
                body = json.loads(e.read().decode())
            except Exception:
                body = {"error": "Reviewer unavailable"}
            return jsonify(body), e.code

        except Exception:
            return jsonify(
                error="Reviewer unavailable"
            ), 503

        document["last_audit"] = now

    return jsonify(body), 202

@app.get("/health")
def health():
    return jsonify(
        status="ok"
    )
