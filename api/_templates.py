"""Deterministic fallback copy: used when Claude is unavailable or its copy fails validation."""
from api._copy_check import DLPS, COHORT_MATCHES


def _n(x):
    if isinstance(x, float) and not x.is_integer():
        return f"{x:.1f}"
    return f"{int(x):,}"


def _card(kicker, headline, body, sticker, **extra):
    return {"kicker": kicker, "headline": headline, "body": body, "sticker": sticker, **extra}


def _dlp(s):
    if s.get("coffee_chats", 0) >= 30:
        return DLPS[3]  # Beyond Yourself
    if s.get("class_hours"):
        return DLPS[2]  # Students Always
    if s.get("b2b_streak", 0) >= 5:
        return DLPS[1]  # Confidence Without Attitude
    return DLPS[0]


def fallback_copy(s: dict) -> dict:
    """Digit-free on purpose: each card's number is rendered from the stats by the browser."""
    c = {"cover": _card("Unofficially presenting", "{first_name}'s 2026 at Haas",
                        "Tap through. We keep nothing.", "WRAPPED 2026")}
    if "class_hours" in s:
        c["class_hours"] = _card("Class, actually attended", "Hours in class",
                                 "Chou Hall knows your face.", "STUDENTS ALWAYS")
    if "coffee_chats" in s:
        c["coffee_chats"] = _card("A perfectly normal amount of coffee", "Coffee chats & meetings",
                                  "Your barista has your recruiting calendar.", "NETWORKING ATHLETE")
    if "busiest_week" in s:
        c["busiest_week"] = _card("The week that tried you", "Your busiest week",
                                  "Oski would have taken a nap.", "SURVIVED IT")
    if "latest_night" in s:
        c["latest_night"] = _card("Still on the calendar at", "Your latest night",
                                  "Golden Bears are nocturnal, apparently.", "NIGHT OWL")
    if "b2b_streak" in s:
        c["b2b_streak"] = _card("Back-to-back-to-back", "Meetings in a row",
                                "No bathroom breaks were scheduled.", "IRON BLADDER")
    if "top_classmate" in s:
        c["top_classmate"] = _card("Your partner in crime", "{top_classmate}",
                                   "Group project soulmates, by the numbers.", "PARTNER IN CRIME")
    if "jargon" in s and s["jargon"].get("top"):
        phrase = s["jargon"]["top"][0]["phrase"]
        c["jargon"] = _card("Your signature move", f"\u201c{phrase}\u201d",
                            "Consultants everywhere salute you.", "FLUENT IN CORPORATE")
    if "career_genre" in s:
        c["career_genre"] = _card("Your career genre", s["career_genre"]["genre"].title(),
                                  "Your outside world, by the calendar.", "YOUR GENRE")
    if "partiful" in s:
        c["partiful"] = _card("RSVP'd and calendar-blocked", "Partiful events",
                              "Your Google Calendar has seen things. Oski approves.", "PARTIFUL ANIMAL")
    match = s.get("cohort") if s.get("cohort") in COHORT_MATCHES else "Oski"
    c["cohort"] = _card("Cohort energy", f"Spiritually, you're {match}", "The calendar has spoken.",
                        "COHORT ENERGY", match=match)
    principle = _dlp(s)
    c["dlp"] = _card("Your Defining Leadership Principle", principle,
                     "Admissions would be proud.", "YOUR DLP", principle=principle)
    c["share"] = _card("That's a wrap on 2026", "Go Bears.", "", "", promotion="Chief Calendar Officer")
    return c
