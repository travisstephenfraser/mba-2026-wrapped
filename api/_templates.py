"""Deterministic fallback copy: used when Claude is unavailable or a card fails validation (then only that card).

Rules the validator enforces here too: no digits or number words (each card's number is drawn from the stats by the
browser), and a headline never repeats the value or label already shown above it. Each card has a few variants; the
choice is seeded by the stats, so a person sees the same copy on every reload and classmates see different copy."""

import hashlib
import json
import random

from api._copy_check import DLPS, COHORT_MATCHES
from api._personas import PERSONAS


def _card(kicker, headline, body, sticker, **extra):
    return {
        "kicker": kicker,
        "headline": headline,
        "body": body,
        "sticker": sticker,
        **extra,
    }


def _dlp(s):
    if s.get("coffee_chats", 0) >= 30:
        return DLPS[3]  # Beyond Yourself
    if s.get("class_hours"):
        return DLPS[2]  # Students Always
    if s.get("b2b_streak", 0) >= 5:
        return DLPS[1]  # Confidence Without Attitude
    return DLPS[0]


COVER = [
    (
        "We read your calendar so your therapist doesn't have to. Tap through.",
        "WRAPPED",
    ),
    (
        "A year of invites accepted, declined and quietly ignored. Tap through.",
        "THE RECEIPTS",
    ),
    ("Your calendar kept score all year. Here's what it saw.", "CALENDAR CONFESSIONS"),
]
CLASS = [
    (
        "You actually went to class",
        "Chou Hall knows your face, your laptop stickers and your favorite outlet.",
        "FRONT ROW ENERGY",
    ),
    (
        "Cold-call ready, mostly",
        "Somewhere a professor is still waiting for you to finish that thought.",
        "STUDENTS ALWAYS",
    ),
    (
        "Tuition: extracted",
        "That's a lot of case discussions where you said 'to build on that.'",
        "HAND RAISED",
    ),
]
COFFEE = [
    (
        "Meetings, coffee, repeat",
        "Recruiters, classmates and that alum who 'loves helping Haasies.' You said yes to all of them.",
        "NETWORKING ATHLETE",
    ),
    (
        "Your calendar has meetings about meetings",
        "Every barista on Bancroft knows your order and your long-term plan.",
        "CAFFEINATED",
    ),
    (
        "Meetings were your cardio",
        "Coffee chats, team syncs, check-ins: if it had an invite, you were in it.",
        "ALWAYS AVAILABLE",
    ),
    (
        "Never met a meeting you skipped",
        "Somewhere {company_1} is still talking about that great coffee chat.",
        "CALENDAR CHAMPION",
    ),
]
BUSY = [
    (
        "The week that tried you",
        "Somewhere in there was a midterm, a case comp and a coffee chat booked over lunch.",
        "SURVIVED IT",
    ),
    (
        "Sleep was a rumor",
        "Oski would have taken a nap. You took another meeting.",
        "GRIND SEASON",
    ),
    (
        "Peak calendar chaos",
        "Your calendar turned into a game of Tetris, and you were losing gracefully.",
        "STILL STANDING",
    ),
]
LATE = [
    (
        "Golden Bears are nocturnal",
        "Nothing good gets scheduled after midnight, and yet here we are.",
        "NIGHT OWL",
    ),
    (
        "Still going, somehow",
        "Group project, deck review or a Partiful? Your calendar isn't telling, and neither are we.",
        "AFTER HOURS",
    ),
    (
        "The late shift",
        "When the rest of Berkeley was asleep, your calendar was taking calls.",
        "MOONLIGHTING",
    ),
]
B2B = [
    (
        "No breaks were scheduled",
        "Water, snacks and bathroom breaks were all marked 'optional.'",
        "IRON BLADDER",
    ),
    (
        "Back-to-back-to-back",
        "You moved between rooms like a consultant between airports.",
        "NO BUFFER",
    ),
    (
        "Calendar Tetris champion",
        "Not a single gap. Your calendar looked like a solved puzzle.",
        "LOCKED IN",
    ),
]
CLASSMATE = [
    (
        "Group project soulmates",
        "Shared invites, shared deadlines and probably a Google Doc with too many comments.",
        "PARTNER IN CRIME",
    ),
    (
        "Your most-booked person",
        "If {first_name} is in the meeting, so is {top_classmate}. That's just science.",
        "RIDE OR DIE",
    ),
    (
        "Where you go, they go",
        "Meetings together, emails back and forth. At this point, put {top_classmate} on your business card.",
        "DYNAMIC DUO",
    ),
]
JARGON = {
    "sync": "You don't meet, you sync. It's like a meeting, but with better posture.",
    "circle back": "You circle back so often you're technically in orbit.",
    "following up": "Following up on your follow-up, as discussed, per the thread.",
    "catch up": "You never just talk to people. You catch up, with an agenda.",
    "intro": "You're the human LinkedIn: everybody gets an intro, nobody leaves unconnected.",
    "touch base": "You've touched so many bases you could coach Cal baseball.",
    "quick question": "Your quick questions are famous for being neither quick nor just the one.",
    "checking in": "Just checking in on your checking in. Hope this finds you well.",
    "deep dive": "You don't skim. You deep dive, with snorkel and slide deck.",
    "urgent": "Everything is urgent until the next urgent thing. You're very in demand.",
    "next steps": "Every conversation ends with next steps. Even the casual ones.",
}
JARGON_ANY = [
    "Consultants everywhere salute you. LinkedIn has been notified.",
    "Somewhere a slide deck just aligned itself in your honor.",
    "You speak fluent corporate, and you're not even trying to quit.",
]
PERSONA = {
    "deck_doctor": (
        "Slides on, problems solved",
        "Case prep, client calls and a deck that's always on version final-final. MBB is probably drafting your welcome email.",
    ),
    "spreadsheet_sniper": (
        "Your shortcuts have shortcuts",
        "Superdays, models and a mouse you haven't touched since orientation. The buy side can sense you.",
    ),
    "roadmap_whisperer": (
        "Shipping it, eventually",
        "Product sense, user empathy and strong opinions about the roadmap. A PRD somewhere is waiting for your comments.",
    ),
    "garage_genius": (
        "Pre-revenue, post-hype",
        "Pitches, investors and a pivot every other week. Your cap table is mostly vibes, and SkyDeck knows your name.",
    ),
    "world_fixer": (
        "Saving the planet between classes",
        "Climate panels, impact chats and a reusable bottle with opinions. You came to change the world, and the case comp too.",
    ),
}
PARTIFUL = [
    (
        "RSVP'd and calendar-blocked",
        "Your Google Calendar has seen things. Oski approves.",
        "PARTIFUL ANIMAL",
    ),
    (
        "Social calendar: full",
        "Somewhere between recruiting and midterms, you found time to show up. Respect.",
        "SOCIAL CHAIR ENERGY",
    ),
    (
        "The invites kept coming",
        "Your calendar was half networking, half Partiful, all vibes.",
        "PARTY CIRCUIT",
    ),
]
COHORT = [
    "The calendar has spoken, and it's not taking questions.",
    "Cohort loyalty is complicated. Your calendar is not.",
]
DLP = {
    "Question the Status Quo": (
        "Rules were suggestions",
        "You treated every 'that's how it's done' as an invitation to redo it.",
    ),
    "Confidence Without Attitude": (
        "Humble, but booked solid",
        "Back-to-back meetings and not one humblebrag. Admissions would be proud.",
    ),
    "Students Always": (
        "Forever in the front row",
        "You showed up, took notes and asked the follow-up question everyone was thinking.",
    ),
    "Beyond Yourself": (
        "Showing up for everyone",
        "All those meetings weren't just for you. Haas runs on people like that.",
    ),
}
PROMOTIONS = [
    "Chief Calendar Officer",
    "VP of Circling Back",
    "Head of Coffee Chat Operations",
    "Director of Back-to-Backs",
]


def fallback_copy(s: dict) -> dict:
    rng = random.Random(
        hashlib.sha256(json.dumps(s, sort_keys=True, default=str).encode()).hexdigest()
    )
    pick = rng.choice
    body, sticker = pick(COVER)
    c = {
        "cover": _card(
            "Unofficially presenting", "{first_name}'s 2026 at Haas", body, sticker
        )
    }
    if "class_hours" in s:
        c["class_hours"] = _card("Time spent in Chou Hall", *pick(CLASS))
    if "coffee_chats" in s:
        c["coffee_chats"] = _card("A perfectly normal amount of coffee", *pick(COFFEE))
    if "busiest_week" in s:
        c["busiest_week"] = _card("Your busiest week", *pick(BUSY))
    if "latest_night" in s:
        c["latest_night"] = _card("Your latest night on the calendar", *pick(LATE))
    if "b2b_streak" in s:
        c["b2b_streak"] = _card("Your longest streak", *pick(B2B))
    if "top_classmate" in s:
        c["top_classmate"] = _card("Your partner in crime", *pick(CLASSMATE))
    if "jargon" in s and s["jargon"].get("top"):
        phrase = s["jargon"]["top"][0]["phrase"]
        c["jargon"] = _card(
            "Your signature move",
            "Fluent in corporate",
            f"“{phrase}”: " + JARGON.get(phrase, pick(JARGON_ANY)),
            "SAID IT AGAIN",
        )
    if "career_genre" in s:
        g = s["career_genre"]
        headline, body = PERSONA.get(
            g["genre"],
            (
                "Where your year points",
                "Scored from who you met and what you scheduled.",
            ),
        )
        runner = PERSONAS.get(g.get("runner_up"))
        if runner:
            body += f" Side quest: {runner}."
        c["career_genre"] = _card(
            "Your career persona", headline, body, "CAREER PERSONA"
        )
    if "partiful" in s:
        c["partiful"] = _card("Partiful, but make it data", *pick(PARTIFUL))
    match = s.get("cohort") if s.get("cohort") in COHORT_MATCHES else "Oski"
    c["cohort"] = _card(
        "Cohort energy",
        f"Spiritually, you're {match}",
        pick(COHORT),
        "COHORT ENERGY",
        match=match,
    )
    principle = _dlp(s)
    headline, body = DLP[principle]
    c["dlp"] = _card(
        "Your Defining Leadership Principle",
        headline,
        body,
        "YOUR DLP",
        principle=principle,
    )
    c["share"] = _card(
        "That's a wrap on 2026",
        "Go Bears.",
        "Screenshot it, share it, then go answer your emails.",
        "",
        promotion=pick(PROMOTIONS),
    )
    return c
