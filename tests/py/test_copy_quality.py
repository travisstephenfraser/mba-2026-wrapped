"""Copy quality: a headline never repeats what the card already shows, and one bad card never costs the rest."""

import itertools
import json
import re

import pytest

import api.index as idx
from api._copy_check import validate_copy, COHORT_MATCHES
from api._personas import PERSONAS
from api._vibes import VIBES
from api._templates import fallback_copy

# What the browser draws above each card's copy: the big value and the small label (public/js/cards.js#statFor).
LABELS = {
    "class_hours": "hours in class",
    "coffee_chats": "meetings & coffee chats",
    "b2b_streak": "meetings back to back",
    "partiful": "Partiful events on your calendar",
    "cohort": "cohort energy",
    "dlp": "your Defining Leadership Principle",
    "wacky_event": "your wackiest calendar event",
}


def norm(t):
    return re.sub(r"[^\w{}]+", " ", str(t).lower()).strip()


def shown_value(cid, s, card):
    if cid == "top_classmate":
        return "{top_classmate}"
    if cid == "jargon":
        return s["jargon"]["top"][0]["phrase"]
    if cid == "career_genre":
        return PERSONAS[s["career_genre"]["genre"]]
    if cid == "dlp":
        return card.get("principle")
    if cid == "cohort":
        return card.get("match")
    if cid == "wacky_event":
        return card.get("pick")
    return None


def stat_variants():
    phrases = [
        "sync",
        "circle back",
        "following up",
        "intro",
        "catch up",
        "urgent",
        "deep dive",
    ]
    for i, (genre, phrase, cohort) in enumerate(
        itertools.product(PERSONAS, phrases, [*COHORT_MATCHES, None])
    ):
        yield {
            "class_hours": 100 + i,
            "coffee_chats": 10 + i * 3,
            "busiest_week": {"hours": 40.5, "week_of": "2026-10-12"},
            "latest_night": {"end_local": "01:30", "date": "2026-03-04"},
            "b2b_streak": 3 + i % 6,
            "top_classmate": {"shared_meetings": 4, "emails": 9 + i, "vibe": list(VIBES)[i % len(VIBES)],
                              "also": [{"shared_meetings": 3, "emails": 2, "vibe": "coffee"}]},
            "clique": {"size": 2 + i % 4, "gatherings": 3 + i, "vibe": list(VIBES)[(i + 3) % len(VIBES)]},
            "wacky_event": {"candidates": ["Goat yoga 🐐", "Silent disco", "Polar plunge"]},
            "jargon": {"top": [{"phrase": phrase, "count": 7}], "scanned": 90},
            "career_genre": {
                "genre": genre,
                "share_pct": 40,
                "runner_up": "world_fixer" if genre != "world_fixer" else None,
            },
            "partiful": {"events": 5 + i % 9},
            "totals": {"events": 900, "meeting_hours": 300.0, "sent_emails": 1000},
            "cohort": cohort,
            "titles": [],
        }


def test_template_headlines_never_repeat_the_value_or_label_shown_above():
    for s in stat_variants():
        for cid, card in fallback_copy(s).items():
            h = norm(card["headline"])
            value = shown_value(cid, s, card)
            assert value is None or h != norm(value), (cid, card["headline"])
            assert cid not in LABELS or h != norm(LABELS[cid]), (cid, card["headline"])


def test_every_template_variant_passes_the_validator():
    for s in stat_variants():
        assert validate_copy(fallback_copy(s), s) == [], s


def test_templates_vary_between_people_but_not_between_reloads():
    bodies = {fallback_copy(s)["coffee_chats"]["body"] for s in stat_variants()}
    assert len(bodies) >= 3
    s = next(stat_variants())
    assert fallback_copy(s) == fallback_copy(json.loads(json.dumps(s)))


def test_persona_and_principle_cards_have_their_own_jokes():
    by_genre = {
        g: fallback_copy(
            {
                **next(stat_variants()),
                "career_genre": {"genre": g, "share_pct": 40, "runner_up": None},
            }
        )["career_genre"]["body"]
        for g in PERSONAS
    }
    assert len(set(by_genre.values())) == len(PERSONAS)


def claude_like(s):
    c = fallback_copy(s)
    for card in c.values():
        card["kicker"] = "From Claude"
    return c


@pytest.mark.parametrize(
    "cid,headline",
    [
        ("top_classmate", "{top_classmate}"),
        ("jargon", "“sync”"),
        ("career_genre", "The Garage Genius"),
        ("dlp", "Beyond Yourself"),
        ("cohort", "Gold!"),
    ],
)
def test_validator_flags_a_headline_that_only_repeats_the_value(cid, headline):
    s = {
        **next(stat_variants()),
        "jargon": {"top": [{"phrase": "sync", "count": 7}], "scanned": 9},
        "career_genre": {"genre": "garage_genius", "share_pct": 40, "runner_up": None},
    }
    c = claude_like(s)
    c["dlp"]["principle"] = "Beyond Yourself"
    c["cohort"]["match"] = "Gold"
    c[cid]["headline"] = headline
    problems = validate_copy(c, s)
    assert any(cid in p and "repeats" in p for p in problems), problems


@pytest.fixture
def client():
    idx._hits.clear()
    return idx.app.test_client()


def test_one_bad_card_falls_back_alone_and_claude_keeps_the_rest(
    client, monkeypatch, capsys
):
    s = next(stat_variants())

    def gen(stats, problems=None):
        c = claude_like(stats)
        c["jargon"]["body"] = "You said it often, like, a lot: seven times."
        return c

    monkeypatch.setattr(idx, "generate_copy", gen)
    body = client.post(
        "/api/copy", json=s, environ_base={"REMOTE_ADDR": "1.2.3.4"}
    ).get_json()
    assert body["source"] == "mixed"
    assert body["copy"]["jargon"] == fallback_copy(s)["jargon"]
    assert body["copy"]["coffee_chats"]["kicker"] == "From Claude"
    assert validate_copy(body["copy"], s) == []
    log = capsys.readouterr().out
    assert '"source": "mixed"' in log and '"kinds": {"number_word": 1}' in log
    assert "seven" not in log


@pytest.mark.parametrize("line", ["Nobody else's calendar has this.", "No one else in the class booked this.",
                                  "You out-coffee'd everyone else.", "More coffee chats than anyone at Haas."])
def test_copy_never_claims_a_comparison_the_app_cannot_make(line):
    # The server sees one person's stats and nobody else's; "nobody else" is an invented claim.
    s = next(stat_variants())
    c = claude_like(s)
    c["coffee_chats"]["body"] = line
    assert any("compar" in p for p in validate_copy(c, s)), line


@pytest.mark.parametrize("line", ["First in the class at coffee chats.", "Top of the cohort, obviously.",
                                  "The best in the program at syncing.", "Number one among your classmates."])
def test_f4_superlatives_over_other_people_are_comparisons_too(line):
    s = next(stat_variants())
    c = claude_like(s)
    c["coffee_chats"]["body"] = line
    assert any("compar" in p for p in validate_copy(c, s)), line


@pytest.mark.parametrize("promo,ok", [("Chief Calendar Officer", True), ("VP of Circling Back", True),
                                      ("Head of Coffee Chat Operations", True),
                                      ("Lunch buddy of Priya forever and always", False), ("Legend", False)])
def test_f4_the_promotion_on_the_share_image_must_be_job_title_shaped(promo, ok):
    s = next(stat_variants())
    c = claude_like(s)
    c["share"]["promotion"] = promo
    flagged = any("promotion" in p for p in validate_copy(c, s))
    assert flagged != ok, promo


def test_job_title_words_match_between_server_and_share_image():
    import pathlib
    from api._copy_check import JOB_TITLE
    js = (pathlib.Path(__file__).resolve().parents[2] / "public/js/share.js").read_text()
    words = lambda src: set(re.search(r"\\b\((.*?)\)\\b", src).group(1).split("|"))
    assert words(js.split("const JOB_TITLE = /", 1)[1]) == words(JOB_TITLE.pattern)
