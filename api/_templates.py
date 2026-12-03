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
    c = {"cover": _card("Unofficially presenting", "{first_name}'s 2026 at Haas",
                        "Tap through. Nothing leaves this wrap.", "WRAPPED 2026")}
    if "class_hours" in s:
        c["class_hours"] = _card("Class, actually attended", f"{_n(s['class_hours'])} hours in class",
                                 "Chou Hall knows your face.", "STUDENTS ALWAYS")
    if "coffee_chats" in s:
        c["coffee_chats"] = _card("A perfectly normal amount of coffee", f"{_n(s['coffee_chats'])} coffee chats & meetings",
                                  "Your barista has your recruiting calendar.", "NETWORKING ATHLETE")
    if "busiest_week" in s:
        c["busiest_week"] = _card("The week that tried you", f"{_n(s['busiest_week']['hours'])} hours in one week",
                                  "Oski would have taken a nap.", "SURVIVED IT")
    if "latest_night" in s:
        c["latest_night"] = _card("Still on the calendar at", s["latest_night"]["end_local"],
                                  "Golden Bears are nocturnal, apparently.", "NIGHT OWL")
    if "b2b_streak" in s:
        c["b2b_streak"] = _card("Back-to-back-to-back", f"{_n(s['b2b_streak'])} meetings in a row",
                                "No bathroom breaks were scheduled.", "IRON BLADDER")
    if "top_classmate" in s:
        c["top_classmate"] = _card("Your partner in crime", "{top_classmate}",
                                   "Group project soulmates, by the numbers.", "PARTNER IN CRIME")
    if "jargon" in s and s["jargon"].get("top"):
        t = s["jargon"]["top"][0]
        c["jargon"] = _card("Your signature move", f"\u201c{t['phrase']}\u201d", 
                            f"Used {_n(t['count'])} times. Consultants everywhere salute you.", "FLUENT IN CORPORATE")
    if "career_genre" in s:
        g = s["career_genre"]
        c["career_genre"] = _card("Your career genre", g["genre"].title(),
                                  f"{_n(g['share_pct'])}% of your outside world, by the calendar.", "YOUR GENRE")
    if "partiful" in s:
        c["partiful"] = _card("RSVP'd and calendar-blocked", f"{_n(s['partiful']['events'])} Partiful events",
                              "Your Google Calendar has seen things. Oski approves.", "PARTIFUL ANIMAL")
    match = s.get("cohort") if s.get("cohort") in COHORT_MATCHES else "Oski"
    c["cohort"] = _card("Cohort energy", f"Spiritually, you're {match}", "The calendar has spoken.",
                        "COHORT ENERGY", match=match)
    principle = _dlp(s)
    c["dlp"] = _card("Your Defining Leadership Principle", principle,
                     "Admissions would be proud.", "YOUR DLP", principle=principle)
    c["share"] = _card("That's a wrap on 2026", "Go Bears.", "", "", promotion="Chief Calendar Officer")
    return c
