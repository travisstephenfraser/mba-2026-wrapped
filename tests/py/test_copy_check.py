import copy as _copy

from api._copy_check import validate_copy, DLPS
from api._templates import fallback_copy

FULL = {
    "class_hours": 312.5, "coffee_chats": 142,
    "busiest_week": {"hours": 61.5, "week_of": "2026-10-12"},
    "latest_night": {"end_local": "01:30", "date": "2026-03-04"},
    "b2b_streak": 6,
    "top_classmate": {"shared_meetings": 14, "emails": 22},
    "career_genre": {"genre": "deck_doctor", "share_pct": 42, "runner_up": "roadmap_whisperer"},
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
        "coffee_chats": card("That is a lot of coffee"),
        "cohort": card("Spiritually Axe", match="Axe"),
        "dlp": card("You are Students Always", principle="Students Always"),
        "share": card("Go Bears", promotion="Chief Coffee Officer"),
    }


def test_good_copy_passes():
    assert validate_copy(good_copy(), FULL) == []


def test_flags_any_digit_even_if_true():
    c = good_copy()
    c["coffee_chats"]["headline"] = "142 coffee chats"
    assert any("digit" in p for p in validate_copy(c, FULL))


def test_flags_number_words_multipliers_and_ranks():
    for text in ["Forty-seven chats", "Seven in a row", "a dozen syncs", "twice as many", "3x your cohort", "#1 networker", "out by 3am"]:
        c = good_copy()
        c["coffee_chats"]["body"] = text
        assert validate_copy(c, FULL), text


def test_everyday_words_that_look_numeric_pass():
    c = good_copy()
    c["coffee_chats"]["body"] = "No one does it like you, and that is the one thing we know."
    assert validate_copy(c, FULL) == []


def test_flags_names_that_appear_next_to_separators_in_titles():
    s = {**FULL, "titles": ["Travis - Tom Lunch", "Priya / Travis sync", "Leading People"]}
    c = good_copy()
    c["coffee_chats"]["body"] = "Lunch with Tom was the highlight."
    assert any("Tom" in p for p in validate_copy(c, s))
    c["coffee_chats"]["body"] = "Priya kept you honest."
    assert any("Priya" in p for p in validate_copy(c, s))
    c["coffee_chats"]["body"] = "Leading People had you leading people."
    assert validate_copy(c, s) == []


def test_validator_survives_malformed_cards():
    c = good_copy()
    c["dlp"] = "Students Always"
    assert validate_copy(c, FULL)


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


def test_fallback_passes_validation_for_full_and_minimal():
    assert validate_copy(fallback_copy(FULL), FULL) == []
    assert validate_copy(fallback_copy(MINIMAL), MINIMAL) == []


def test_fallback_is_deterministic_and_uses_known_principle():
    a, b = fallback_copy(_copy.deepcopy(FULL)), fallback_copy(_copy.deepcopy(FULL))
    assert a == b
    assert a["dlp"]["principle"] in DLPS


def test_partiful_card_needs_its_stat_and_fallback_covers_it():
    c = good_copy()
    c["partiful"] = card("Party animal")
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
    c["jargon"] = card("You said circle back a lot")
    assert any("jargon" in p for p in validate_copy(c, MINIMAL))


def test_fallback_names_the_coffee_card_coffee_chats_and_meetings():
    fb = fallback_copy(FULL)
    assert "meetings" in fb["coffee_chats"]["headline"].lower()


def test_fallback_copy_has_no_digits_anywhere():
    import re
    for st in (FULL, MINIMAL, {**FULL, "partiful": {"events": 14}, "jargon": {"top": [{"phrase": "circle back", "count": 37}], "scanned": 9}}):
        fb = fallback_copy(st)
        texts = [t for card_ in fb.values() for t in card_.values() if isinstance(t, str)]
        bad = [t for t in texts if re.search(r"\d", re.sub(r"\{\w+\}", "", t).replace("2026", ""))]
        assert bad == [], bad


def test_fallback_cover_does_not_claim_nothing_leaves():
    assert "Nothing leaves" not in str(fallback_copy(FULL))
