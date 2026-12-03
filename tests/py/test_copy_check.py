import copy as _copy

from api._copy_check import validate_copy, allowed_numbers, DLPS
from api._templates import fallback_copy

FULL = {
    "class_hours": 312.5, "coffee_chats": 142,
    "busiest_week": {"hours": 61.5, "week_of": "2026-10-12"},
    "latest_night": {"end_local": "01:30", "date": "2026-03-04"},
    "b2b_streak": 6,
    "top_classmate": {"shared_meetings": 14, "emails": 22},
    "career_genre": {"genre": "consulting", "share_pct": 42},
    "totals": {"events": 1104, "meeting_hours": 890.0, "sent_emails": 1204},
    "cohort": "Gold",
    "titles": ["MBA 205 Leading People", "Coffee chat"],
}
MINIMAL = {"totals": {"events": 12, "meeting_hours": 9.5, "sent_emails": None}, "cohort": None, "titles": []}


def card(headline, body="", **extra):
    return {"kicker": "k", "headline": headline, "body": body, "sticker": "s", **extra}


def good_copy():
    return {
        "cover": card("{first_name}'s 2026"),
        "coffee_chats": card("You logged 142 coffee chats"),
        "cohort": card("Spiritually Axe", match="Axe"),
        "dlp": card("You are Students Always", principle="Students Always"),
        "share": card("Go Bears", promotion="Chief Coffee Officer"),
    }


def test_good_copy_passes():
    assert validate_copy(good_copy(), FULL) == []


def test_flags_number_not_in_stats():
    c = good_copy()
    c["coffee_chats"]["headline"] = "You logged 143 coffee chats"
    assert any("143" in p for p in validate_copy(c, FULL))


def test_accepts_comma_grouped_and_percent_forms():
    c = good_copy()
    c["coffee_chats"]["body"] = "1,204 emails sent and 42% consulting."
    assert validate_copy(c, FULL) == []


def test_accepts_times_and_title_numbers():
    c = good_copy()
    c["coffee_chats"]["body"] = "Still in MBA 205 mode at 01:30."
    assert validate_copy(c, FULL) == []


def test_flags_unknown_placeholder_and_accepts_known():
    c = good_copy()
    c["coffee_chats"]["body"] = "With {top_classmate} and {advisor_name}"
    problems = validate_copy(c, FULL)
    assert any("advisor_name" in p for p in problems)
    assert not any("top_classmate" in p for p in problems)


def test_flags_card_for_absent_stat():
    c = good_copy()
    c["class_hours"] = card("Lots of class")
    assert any("class_hours" in p for p in validate_copy(c, MINIMAL))


def test_flags_bad_principle_and_missing_fields():
    c = good_copy()
    c["dlp"]["principle"] = "Move Fast"
    del c["share"]["promotion"]
    problems = validate_copy(c, FULL)
    assert any("principle" in p for p in problems)
    assert any("promotion" in p for p in problems)


def test_allowed_numbers_has_expected_forms():
    a = allowed_numbers(FULL)
    assert {"1204", "1,204", "312.5", "42%", "2026", "12", "01:30"} <= a


def test_fallback_passes_validation_for_full_and_minimal():
    assert validate_copy(fallback_copy(FULL), FULL) == []
    assert validate_copy(fallback_copy(MINIMAL), MINIMAL) == []


def test_fallback_is_deterministic_and_uses_known_principle():
    a, b = fallback_copy(_copy.deepcopy(FULL)), fallback_copy(_copy.deepcopy(FULL))
    assert a == b
    assert a["dlp"]["principle"] in DLPS


def test_partiful_card_needs_its_stat_and_fallback_covers_it():
    c = good_copy()
    c["partiful"] = card("3 Partiful events")
    assert any("partiful" in p for p in validate_copy(c, MINIMAL))
    s = {**FULL, "partiful": {"events": 14}}
    fb = fallback_copy(s)
    assert "partiful" in fb
    assert validate_copy(fb, s) == []
    assert "host" not in str(fb["partiful"]).lower()


def test_digits_inside_placeholders_are_not_numbers():
    c = good_copy()
    c["coffee_chats"]["body"] = "{company_1} and {company_2} could recite your questions."
    assert validate_copy(c, FULL) == []


def test_jargon_card_validates_and_fallback_covers_it():
    s = {**FULL, "jargon": {"top": [{"phrase": "circle back", "count": 37}, {"phrase": "quick question", "count": 12}], "scanned": 1204}}
    fb = fallback_copy(s)
    assert "jargon" in fb and "circle back" in str(fb["jargon"]).lower()
    assert validate_copy(fb, s) == []
    c = good_copy()
    c["jargon"] = card("You said circle back 37 times")
    assert any("jargon" in p for p in validate_copy(c, MINIMAL))


def test_fallback_names_the_coffee_card_coffee_chats_and_meetings():
    fb = fallback_copy(FULL)
    assert "meetings" in fb["coffee_chats"]["headline"].lower()
