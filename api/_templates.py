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
# What the partner-in-crime card says about the kind of meetings you shared (stats.top_classmate.vibe).
PARTNER_BODY = {
    "group_project": "Shared decks, shared deadlines and a Google Doc with way too many comments. Foxhole certified.",
    "recruiting": "Mock interviews, case drills and pep talks before every superday. Somebody hire the pair of you.",
    "study": "Problem sets, exam cram and a mutual vow to never speak of that midterm again.",
    "club": "Board meetings, event planning and a group chat that never sleeps. The club runs on you both.",
    "social": "If there was a party, you were both on the list. Probably as a package deal.",
    "coffee": "So many coffee chats that the baristas think you have a standing reservation.",
    "mystery": "Lots of meetings, very vague titles. Whatever you were plotting with {top_classmate}, we respect it.",
}
CLIQUE = [
    ("Same faces, every invite", "SQUAD GOALS"),
    ("The group chat, but on a calendar", "THE CREW"),
    ("Where one goes, the rest RSVP", "TRAVEL IN PACKS"),
]
CREW_BODY = {  # the vibe's own name ("Your party crew") is already printed above the copy, so these don't repeat it
    "group_project": "Deck reviews, deadline panics and one hero who always ends up formatting the slides.",
    "recruiting": "Case drills, interview debriefs and an unreasonable amount of moral support.",
    "study": "Cram sessions, shared notes and snacks of questionable nutritional value.",
    "club": "Board meetings, event planning and quiet plans for world domination.",
    "social": "The people who made sure your calendar wasn't all coffee chats.",
    "coffee": "Same table, same crew, same oat-milk debate.",
    "mystery": "A secret society with a shared calendar. What you meet about stays between you and Oski.",
}
WACKY = [
    ("Your calendar's plot twist", "Somewhere between case prep and coffee chats, you said yes to this. No notes.", "MAIN CHARACTER"),
    ("Not on the syllabus", "Of everything on your calendar this year, this is the one we'd ask about first.", "LEGENDARY RSVP"),
    ("The receipt says it happened", "Your calendar has seen things, and this was the wildest. Oski is impressed.", "NO REGRETS"),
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
        headline, body, sticker = pick(CLASSMATE)
        vibe = s["top_classmate"].get("vibe")
        if vibe in PARTNER_BODY:
            body = PARTNER_BODY[vibe]
        c["top_classmate"] = _card("Your partner in crime", headline, body, sticker)
    if "clique" in s:
        headline, sticker = pick(CLIQUE)
        c["clique"] = _card("Your clique", headline, CREW_BODY.get(s["clique"].get("vibe"), CREW_BODY["mystery"]), sticker)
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
    if "wacky_event" in s:
        c["wacky_event"] = _card("Your wackiest event", *pick(WACKY), pick=s["wacky_event"]["candidates"][0])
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
