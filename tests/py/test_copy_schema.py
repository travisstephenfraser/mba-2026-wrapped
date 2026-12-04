"""The copy schema must stay small. Strict structured outputs compile it to a grammar with a size limit; a schema with
one object per card hit that limit at 14 cards (2026-12-04: every prod wrap fell back to templates). One array of
identical card items keeps the grammar the same size however many cards there are."""
import json

import api.index as idx
from api._claude_copy import cards_to_copy, copy_schema
from api._templates import fallback_copy

FULL = {"class_hours": 312.5, "coffee_chats": 47, "busiest_week": {"hours": 61.5, "week_of": "2026-10-12"},
        "latest_night": {"end_local": "01:30", "date": "2026-03-04"}, "b2b_streak": 6,
        "top_classmate": {"shared_meetings": 9, "emails": 14, "vibe": "group_project", "also": []},
        "clique": {"size": 3, "gatherings": 7, "vibe": "recruiting"}, "jargon": {"top": [{"phrase": "sync", "count": 9}], "scanned": 50},
        "career_genre": {"genre": "deck_doctor", "share_pct": 58, "runner_up": None}, "partiful": {"events": 14},
        "wacky_event": {"candidates": ["Goat yoga", "Silent disco"]},
        "totals": {"events": 900, "meeting_hours": 300.0, "sent_emails": 1000}, "cohort": "Gold", "titles": []}


def test_schema_size_does_not_grow_with_the_number_of_cards():
    text = json.dumps(copy_schema(FULL))
    assert text.count('"kicker": {') == 1, "one card item schema, not one per card"
    ids = copy_schema(FULL)["properties"]["cards"]["items"]["properties"]["id"]["enum"]
    assert len(ids) == 15


def test_array_reply_converts_to_cards_with_their_extras():
    card = lambda h: {"kicker": "k", "headline": h, "body": "b", "sticker": "S"}
    raw = {"cards": [{"id": "cover", **card("A")}, {"id": "cohort", **card("B")}, {"id": "cohort", **card("dupe")},
                     {"id": "dlp", **card("C")}, {"id": "share", **card("D")}, {"id": "wacky_event", **card("E")}],
           "cohort_match": "Axe", "dlp_principle": "Students Always", "promotion": "VP of Syncs", "wacky_pick": "Silent disco"}
    c = cards_to_copy(raw)
    assert c["cohort"] == {**card("B"), "match": "Axe"}, "first card for an id wins"
    assert c["dlp"]["principle"] == "Students Always" and c["share"]["promotion"] == "VP of Syncs"
    assert c["wacky_event"]["pick"] == "Silent disco" and c["cover"] == card("A")


def test_a_card_claude_skipped_is_filled_from_templates(monkeypatch):
    idx._hits.clear()
    def gen(stats, problems=None):
        c = fallback_copy(stats)
        del c["partiful"]
        for v in c.values():
            v["kicker"] = "From Claude"
        return c
    monkeypatch.setattr(idx, "generate_copy", gen)
    body = idx.app.test_client().post("/api/copy", json=FULL, environ_base={"REMOTE_ADDR": "7.7.7.7"}).get_json()
    assert body["source"] == "mixed"
    assert body["copy"]["partiful"] == fallback_copy(FULL)["partiful"]
    assert body["copy"]["coffee_chats"]["kicker"] == "From Claude"
