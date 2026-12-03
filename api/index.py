"""MBA 2026 Wrapped API. One job: turn counts-only stats into card copy."""
import sys
from pathlib import Path

# Vercel runs api/index.py as the entrypoint; make the repo root importable so `api._*` helpers resolve.
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from flask import Flask, jsonify, request, send_from_directory

PUBLIC = Path(__file__).resolve().parent.parent / "public"
# On Vercel the CDN serves public/; these static routes only matter for local `flask run`.
app = Flask(__name__, static_folder=str(PUBLIC), static_url_path="")


@app.get("/")
def index():
    return send_from_directory(PUBLIC, "index.html")

import os
import time
from collections import defaultdict, deque

from api._claude_copy import generate_copy
from api._copy_check import EMAIL_RE, validate_copy
from api._templates import fallback_copy

PUBLIC_KEYS = {"class_hours", "coffee_chats", "busiest_week", "latest_night", "b2b_streak",
               "top_classmate", "jargon", "career_genre", "partiful", "totals", "cohort", "titles"}
RATE_LIMIT, RATE_WINDOW = 30, 60.0  # campus Wi-Fi puts many students behind one NAT IP
_hits: dict[str, deque] = defaultdict(deque)


def _strings(obj):
    if isinstance(obj, str):
        yield obj
    elif isinstance(obj, dict):
        for v in obj.values():
            yield from _strings(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from _strings(v)


def _rate_limited(ip: str) -> bool:
    now, q = time.monotonic(), _hits[ip]
    while q and now - q[0] > RATE_WINDOW:
        q.popleft()
    if len(q) >= RATE_LIMIT:
        return True
    q.append(now)
    return False


@app.get("/api/health")
def health():
    # The OAuth client ID is public by design (it ships in every page); configured via env, not code.
    return jsonify(ok=True, client_id=os.environ.get("GOOGLE_CLIENT_ID"))


@app.post("/api/copy")
def copy():
    ip = (request.headers.get("x-forwarded-for") or request.remote_addr or "?").split(",")[0].strip()
    if _rate_limited(ip):
        return jsonify(error="slow down"), 429
    stats = request.get_json(silent=True)
    if not isinstance(stats, dict) or set(stats) - PUBLIC_KEYS:
        return jsonify(error="unexpected fields"), 400
    if any(EMAIL_RE.search(s) for s in _strings(stats)):
        return jsonify(error="email addresses are not accepted"), 400

    problems = None
    for _ in range(2):
        try:
            candidate = generate_copy(stats, problems)
        except Exception:  # any model/API failure degrades to templates; the body is never logged
            break
        try:
            problems = validate_copy(candidate, stats) if isinstance(candidate, dict) else ["copy was not a JSON object"]
        except Exception:  # a malformed card must degrade to templates, never a 500 that loses the wrap
            break
        if not problems:
            return jsonify(copy=candidate, source="claude")
    return jsonify(copy=fallback_copy(stats), source="fallback")
