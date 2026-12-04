"""Partners in crime (vibes, runners-up), the clique card and the wackiest-event card, server side."""
import pathlib
import re

import pytest

import api.index as idx
from api._claude_copy import copy_schema
from api._copy_check import validate_copy
from api._templates import CREW_BODY, PARTNER_BODY, fallback_copy
from api._vibes import MEANINGS, VIBES

STATS = {
    "coffee_chats": 42,
    "top_classmate": {"shared_meetings": 9, "emails": 14, "vibe": "group_project",
                      "also": [{"shared_meetings": 5, "emails": 3, "vibe": "social"}]},
    "clique": {"size": 3, "gatherings": 7, "vibe": "recruiting"},
    "wacky_event": {"candidates": ["Goat yoga 🐐", "Escape room 2.0", "Silent disco"]},
    "totals": {"events": 900, "meeting_hours": 610.5, "sent_emails": 1204},
    "cohort": "Gold",
    "titles": ["Goat yoga 🐐", "Escape room 2.0", "Silent disco", "Coffee chat"],
}


@pytest.fixture
def client():
    idx._hits.clear()
    return idx.app.test_client()


def post(client, body):
    return client.post("/api/copy", json=body, environ_base={"REMOTE_ADDR": "7.7.7.7"})


def test_vibe_lists_match_between_browser_and_server():
    js = (pathlib.Path(__file__).resolve().parents[2] / "public/js/stats/crew.js").read_text()
    found = re.findall(r'^  (\w+): \{ partner: "([^"]+)", crew: "([^"]+)" \},$', js, re.M)
    assert {k: {"partner": p, "crew": c} for k, p, c in found} == VIBES
    assert set(MEANINGS) == set(VIBES) == set(PARTNER_BODY) == set(CREW_BODY)


def test_new_cards_are_accepted_and_fallback_covers_them(client, monkeypatch):
    monkeypatch.setattr(idx, "generate_copy", lambda s, problems=None: fallback_copy(s))
    body = post(client, STATS).get_json()
    assert body["source"] == "claude"
    copy = body["copy"]
    assert {"clique", "wacky_event"} <= set(copy)
    assert copy["wacky_event"]["pick"] == "Goat yoga 🐐"
    assert "Foxhole" in copy["top_classmate"]["body"]
    assert copy["clique"]["body"] == CREW_BODY["recruiting"]


@pytest.mark.parametrize("patch", [
    {"top_classmate": {"shared_meetings": 9, "emails": 14, "vibe": "besties"}},
    {"top_classmate": {"shared_meetings": 9, "emails": 14, "also": [{"shared_meetings": 1, "emails": 1, "vibe": "coffee"}] * 3}},
    {"top_classmate": {"shared_meetings": 9, "emails": 14, "also": [{"shared_meetings": 1, "emails": 1, "vibe": "x"}]}},
    {"top_classmate": {"shared_meetings": 9, "emails": 14, "also": ["Sam"]}},
    {"clique": {"size": 3, "gatherings": 7, "vibe": "cult"}},
    {"clique": {"size": "three", "gatherings": 7, "vibe": "social"}},
    {"clique": ["Sam", "Priya"]},
    {"wacky_event": {"candidates": []}},
    {"wacky_event": {"candidates": ["a"] * 6}},
    {"wacky_event": {"candidates": ["y" * 151]}},
    {"wacky_event": {"candidates": [7]}},
    {"wacky_event": ["Goat yoga"]},
])
def test_malformed_new_stats_are_rejected_before_claude(client, monkeypatch, patch):
    called = []
    monkeypatch.setattr(idx, "generate_copy", lambda s, problems=None: called.append(1) or fallback_copy(s))
    assert post(client, {**STATS, **patch}).status_code == 400
    assert called == []


def test_the_old_top_classmate_shape_is_still_accepted(client, monkeypatch):
    monkeypatch.setattr(idx, "generate_copy", lambda s, problems=None: fallback_copy(s))
    assert post(client, {**STATS, "top_classmate": {"shared_meetings": 9, "emails": 14}}).status_code == 200


def test_wacky_pick_must_be_a_candidate_but_may_hold_digits_and_names():
    c = fallback_copy(STATS)
    c["wacky_event"]["pick"] = "Escape room 2.0"
    assert validate_copy(c, STATS) == []
    c["wacky_event"]["pick"] = "Something Claude made up"
    assert any("pick" in p for p in validate_copy(c, STATS))


def test_wacky_headline_may_not_just_repeat_the_pick():
    c = fallback_copy(STATS)
    c["wacky_event"]["headline"] = "Goat yoga!"
    assert any("wacky_event" in p and "repeats" in p for p in validate_copy(c, STATS))


def test_wacky_copy_still_may_not_contain_numbers():
    c = fallback_copy(STATS)
    c["wacky_event"]["body"] = "Version two of the escape room."
    assert any("number word" in p for p in validate_copy(c, STATS))


def test_cards_without_stats_are_flagged():
    minimal = {"totals": {}, "cohort": None, "titles": []}
    c = fallback_copy(STATS)
    assert any("clique" in p for p in validate_copy(c, minimal))
    assert any("wacky_event" in p for p in validate_copy(c, minimal))


def test_schema_limits_the_pick_to_the_candidates_and_skips_absent_cards():
    schema = copy_schema(STATS)
    assert schema["properties"]["wacky_pick"]["enum"] == STATS["wacky_event"]["candidates"]
    assert "clique" in schema["properties"]["cards"]["items"]["properties"]["id"]["enum"]
    bare = copy_schema({"totals": {}, "cohort": None, "titles": []})
    ids = bare["properties"]["cards"]["items"]["properties"]["id"]["enum"]
    assert "clique" not in ids and "wacky_event" not in ids and "wacky_pick" not in bare["properties"]


@pytest.mark.parametrize("vibe", list(VIBES))
def test_every_vibe_template_passes_the_validator(vibe):
    s = {**STATS, "top_classmate": {**STATS["top_classmate"], "vibe": vibe}, "clique": {**STATS["clique"], "vibe": vibe}}
    assert validate_copy(fallback_copy(s), s) == []
