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

import json
import os
import time
from time import monotonic
from collections import defaultdict, deque

from api._claude_copy import generate_copy
from api._copy_check import EMAIL_RE, validate_copy
from api._templates import fallback_copy

PUBLIC_KEYS = {"class_hours", "coffee_chats", "busiest_week", "latest_night", "b2b_streak",
               "top_classmate", "jargon", "career_genre", "partiful", "totals", "cohort", "titles"}
RATE_LIMIT, RATE_WINDOW = 30, 60.0  # campus Wi-Fi puts many students behind one NAT IP
app.config["MAX_CONTENT_LENGTH"] = 64 * 1024  # a real stats body is a few KB; bigger is spend abuse
MAX_TITLES, MAX_TITLE_LEN = 300, 150
RETRY_BUDGET_S = 15.0  # skip the retry if the first Claude call already took this long
NUM = (int, float)


def _shape_problems(s: dict) -> list[str]:
    """Type/size checks so a crafted body can't run up Claude spend or crash the fallback."""
    bad = []
    isnum = lambda v: isinstance(v, NUM) and not isinstance(v, bool)
    for k in ("class_hours", "coffee_chats", "b2b_streak"):
        if k in s and not isnum(s[k]):
            bad.append(k)
    shapes = {"busiest_week": {"hours": NUM, "week_of": str}, "latest_night": {"end_local": str, "date": str},
              "top_classmate": {"shared_meetings": NUM, "emails": NUM}, "career_genre": {"genre": str, "share_pct": NUM},
              "partiful": {"events": NUM}}
    for k, fields in shapes.items():
        if k in s and not (isinstance(s[k], dict) and all(isinstance(s[k].get(f), t) for f, t in fields.items())):
            bad.append(k)
    if "jargon" in s:
        j = s["jargon"]
        ok = isinstance(j, dict) and isinstance(j.get("top"), list) and len(j["top"]) <= 5 and all(
            isinstance(t, dict) and isinstance(t.get("phrase"), str) and len(t["phrase"]) <= 40 and isnum(t.get("count")) for t in j["top"])
        if not ok:
            bad.append("jargon")
    if "totals" in s and not isinstance(s["totals"], dict):
        bad.append("totals")
    if s.get("cohort") not in (None, "Axe", "Blue", "Gold", "Oski", "EWMBA"):
        bad.append("cohort")
    t = s.get("titles", [])
    if not isinstance(t, list) or len(t) > MAX_TITLES or any(not isinstance(x, str) or len(x) > MAX_TITLE_LEN for x in t):
        bad.append("titles")
    return bad
_hits: dict[str, deque] = defaultdict(deque)
MAX_TRACKED_IPS = 5000  # past this, idle IPs are swept so a warm instance's memory stays bounded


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
    now = time.monotonic()
    if len(_hits) > MAX_TRACKED_IPS:
        for k in [k for k, v in _hits.items() if not v or now - v[-1] > RATE_WINDOW]:
            del _hits[k]
    q = _hits[ip]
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
    if _shape_problems(stats):
        return jsonify(error="malformed stats"), 400
    if any(EMAIL_RE.search(s) for s in _strings(stats)):
        return jsonify(error="email addresses are not accepted"), 400

    t0 = monotonic()
    problems = None
    attempts = 0
    for _ in range(2):
        attempts += 1
        try:
            candidate = generate_copy(stats, problems)
        except Exception:  # any model/API failure degrades to templates; the body is never logged
            break
        try:
            problems = validate_copy(candidate, stats) if isinstance(candidate, dict) else ["copy was not a JSON object"]
        except Exception:  # a malformed card must degrade to templates, never a 500 that loses the wrap
            break
        if not problems:
            _log("claude", attempts, 0, t0)
            return jsonify(copy=candidate, source="claude")
        if monotonic() - t0 > RETRY_BUDGET_S:
            break
    _log("fallback", attempts, len(problems or []), t0)
    return jsonify(copy=fallback_copy(stats), source="fallback")


def _log(source: str, attempts: int, problems: int, t0: float) -> None:
    # Counts only, never content: makes the Claude-vs-fallback rate visible in Vercel logs during launch.
    print(json.dumps({"event": "copy", "source": source, "attempts": attempts, "problems": problems,
                      "seconds": round(monotonic() - t0, 1)}), flush=True)
