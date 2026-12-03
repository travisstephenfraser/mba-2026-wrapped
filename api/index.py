"""Haas Wrapped API. One job: turn counts-only stats into card copy."""
from pathlib import Path

from flask import Flask, jsonify, request, send_from_directory

PUBLIC = Path(__file__).resolve().parent.parent / "public"
# On Vercel the CDN serves public/; these static routes only matter for local `flask run`.
app = Flask(__name__, static_folder=str(PUBLIC), static_url_path="")


@app.get("/")
def index():
    return send_from_directory(PUBLIC, "index.html")

# Walking-skeleton stub copy; replaced by Claude + validation in Tasks 5-6.
STUB = {
    "class_hours": ("Class, actually attended", "{n} hours in class", "Chou Hall knows your face."),
    "coffee_chats": ("A perfectly normal amount of coffee", "{n} coffee chats", "Your barista has your recruiting calendar."),
    "busiest_week": ("The week that tried you", "{n} hours in one week", "Oski would have taken a nap."),
    "latest_night": ("Still on the calendar at", "{n}", "Golden Bears are nocturnal, apparently."),
    "b2b_streak": ("Back-to-back-to-back", "{n} meetings in a row", "No bathroom breaks were scheduled."),
}


def _headline_value(key, stats):
    v = stats[key]
    if key == "busiest_week":
        return v["hours"]
    if key == "latest_night":
        return v["end_local"]
    return v


@app.get("/api/health")
def health():
    return jsonify(ok=True)


@app.post("/api/copy")
def copy():
    stats = request.get_json(silent=True) or {}
    out = {"cover": {"kicker": "Unofficially presenting", "headline": "{first_name}'s 2026 at Haas",
                     "body": "Tap through. Nothing leaves this wrap.", "sticker": "WRAPPED 2026"}}
    for key, (kicker, headline, body) in STUB.items():
        if key in stats:
            out[key] = {"kicker": kicker, "headline": headline.format(n=_headline_value(key, stats)),
                        "body": body, "sticker": "YOUR 2026"}
    out["share"] = {"kicker": "That's a wrap on 2026", "headline": "Go Bears.", "body": "",
                    "sticker": "", "promotion": "Chief Calendar Officer"}
    return jsonify(copy=out, source="stub")
