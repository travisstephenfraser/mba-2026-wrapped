"""Validates Claude's card copy against the stats it was given. Any invented number is a defect."""
import re

from api._personas import PERSONAS

CARD_IDS = ["cover", "class_hours", "coffee_chats", "busiest_week", "latest_night", "b2b_streak",
            "top_classmate", "clique", "jargon", "career_genre", "partiful", "wacky_event", "cohort", "dlp", "share"]
STAT_CARDS = {"class_hours", "coffee_chats", "busiest_week", "latest_night", "b2b_streak",
              "top_classmate", "clique", "jargon", "career_genre", "partiful", "wacky_event"}
REQUIRED_CARDS = ("cover", "share")
FIELDS = ("kicker", "headline", "body", "sticker")
DLPS = ["Question the Status Quo", "Confidence Without Attitude", "Students Always", "Beyond Yourself"]
COHORT_MATCHES = ["Axe", "Blue", "Gold", "Oski"]
PLACEHOLDERS = {"first_name", "top_classmate", "company_1", "company_2", "company_3"}
EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+(\.[\w-]+)+")

PH_RE = re.compile(r"\{(\w+)\}")
# Claude writes no numbers at all: every card's number is rendered from the stats on the client
# (independent audit, 2026-12-02: a global number allowlist let swapped/off-by-one/worded numbers through).
DIGIT_RE = re.compile(r"\d")
NUMBER_WORDS = re.compile(
    r"\b(two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|"
    r"eighteen|nineteen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundreds?|thousands?|millions?|"
    r"dozens?|twice|thrice|double|triple|quadruple)\b", re.I)
# Name backstop: the browser strips "w/ Name" and parentheticals from titles; what can remain is a name next to a
# separator ("Travis - Tom Lunch", "Priya / Travis sync"). Those capitalized words may not appear in copy.
AFTER_SEP = re.compile(r"(?:^|\s)(?:[-–/&+x]|<>|and)\s+([A-Z][a-z]+)")
BEFORE_SEP = re.compile(r"([A-Z][a-z]+)\s+(?:[-–/&+x]|<>|and)(?=\s|$)")
NOT_NAMES = {
    "Lunch", "Dinner", "Breakfast", "Coffee", "Sync", "Chat", "Meeting", "Call", "Prep", "Review", "Team", "Weekly", "Intro",
    "Catch", "Office", "Hours", "Class", "Session", "Interview", "Club", "Board", "Project", "Update", "Planning", "Kickoff",
    "Demo", "Final", "Midterm", "Exam", "Quiz", "Lecture", "Section", "Discussion", "Lab", "Week", "Day", "Night", "Party",
    "Trek", "Trip", "Game", "Big", "The", "Haas", "Berkeley", "Cal", "Oski", "Chou", "Cheit", "Spieker", "Axe", "Blue",
    "Gold", "Golden", "Bears", "Partiful", "Google", "Zoom", "Slack", "Canvas", "Faculty", "Leading", "People", "Strategy",
    "Finance", "Marketing", "Accounting", "Coffee", "Happy", "Hour", "Recruiting", "Case", "Networking", "Social",
}


def name_candidates(titles) -> set[str]:
    out = set()
    for t in titles or []:
        for w in AFTER_SEP.findall(str(t)) + BEFORE_SEP.findall(str(t)):
            if w not in NOT_NAMES:
                out.add(w)
    return out


# The server sees one person's stats and nobody else's, so any comparison with other people is invented
# ("Nobody else's calendar has this", 2026-12-04).
COMPARISON = re.compile(r"\b(nobody|no one|no-one|noone) else\b|\b(everyone|everybody) else\b|"
                        r"\bthan (anyone|anybody|everyone|everybody|most people|most of)\b|\brest of (the|your) (class|cohort)\b|"
                        r"\b(first|top|best|number one|no\. ?1|only one|most \w+)\s+(in|of|at|among)\s+(the|your|all|our)?\s*"
                        r"(class|cohort|program|school|haas|classmates|mbas?|everyone)\b", re.I)
# The promotion goes on the share image by default, so it must look like a playful job title and nothing else
# (Codex review F4). Mirrored in public/js/share.js.
JOB_TITLE = re.compile(r"\b(chief|officer|vp|vice president|head|director|lead|manager|president|captain|czar|guru|"
                       r"wizard|ninja|champion|commissioner|ambassador|minister|dean|chair|principal|partner|ceo|coo|cfo|"
                       r"cto|cmo|founder|executive|strategist|architect|specialist|curator|whisperer|overlord|maestro)\b", re.I)

# What the browser draws above each card's copy (public/js/cards.js#statFor). A headline that says the same thing again
# reads as a stutter ("Sam / Sam"), so it counts as a problem and Claude retries.
LABELS = {"class_hours": "hours in class", "coffee_chats": "meetings & coffee chats", "b2b_streak": "meetings back to back",
          "partiful": "Partiful events on your calendar", "cohort": "cohort energy", "dlp": "your Defining Leadership Principle",
          "wacky_event": "your wackiest calendar event"}
# Fields that hold a value chosen from the stats rather than written copy: the wacky event's pick is one of the user's own
# (already scrubbed) calendar titles, so it may contain digits or a name; it is checked for membership instead.
CHOSEN_FIELDS = {"pick"}


def _norm(t) -> str:
    return re.sub(r"^the ", "", re.sub(r"[^\w{}]+", " ", str(t).lower()).strip())


def _shown_value(cid: str, card: dict, stats: dict):
    if cid == "top_classmate":
        return "{top_classmate}"
    if cid == "jargon":
        top = (stats.get("jargon") or {}).get("top") or [{}]
        return top[0].get("phrase") if isinstance(top[0], dict) else None
    if cid == "career_genre":
        return PERSONAS.get((stats.get("career_genre") or {}).get("genre"))
    if cid == "dlp":
        return card.get("principle")
    if cid == "cohort":
        return card.get("match")
    if cid == "wacky_event":
        return card.get("pick")
    return None


def card_problems(copy: dict, stats: dict) -> dict[str, list[str]]:
    """Problems keyed by card id, so a failing card can fall back alone."""
    out: dict[str, list[str]] = {}
    add = lambda cid, msg: out.setdefault(cid, []).append(msg)
    names = name_candidates(stats.get("titles"))
    for cid in REQUIRED_CARDS:
        if cid not in copy:
            add(cid, f"missing card {cid}")
    for cid, c in copy.items():
        if cid not in CARD_IDS:
            add(cid, f"unknown card {cid}")
            continue
        if cid in STAT_CARDS and cid not in stats:
            add(cid, f"card {cid} has no stat behind it")
        if not isinstance(c, dict):
            add(cid, f"card {cid} is not an object")
            continue
        for f in FIELDS:
            if not isinstance(c.get(f), str):
                add(cid, f"card {cid} missing field {f}")
        for f, v in c.items():
            if not isinstance(v, str) or f in CHOSEN_FIELDS:
                continue
            bare = PH_RE.sub(" ", v).replace("2026", " ")  # placeholders and the year aren't stats
            if DIGIT_RE.search(bare) or "%" in bare or "#" in bare:
                add(cid, f"card {cid}.{f}: contains a digit; numbers are shown separately, write around them")
            m = NUMBER_WORDS.search(bare)
            if m:
                add(cid, f"card {cid}.{f}: number word '{m.group(0)}'; numbers are shown separately")
            for w in re.findall(r"\b[A-Z][a-z]+\b", bare):
                if w in names:
                    add(cid, f"card {cid}.{f}: '{w}' looks like a person's name from a calendar title")
            for ph in PH_RE.findall(v):
                if ph not in PLACEHOLDERS:
                    add(cid, f"card {cid}.{f}: unknown placeholder {{{ph}}}")
            if EMAIL_RE.search(v):
                add(cid, f"card {cid}.{f}: contains an email address")
            if COMPARISON.search(bare):
                add(cid, f"card {cid}.{f}: claims a comparison with other people; you only see this one person's year")
        h = _norm(c.get("headline", ""))
        shown = [x for x in (_shown_value(cid, c, stats), LABELS.get(cid)) if x]
        if h and any(h == _norm(x) for x in shown):
            add(cid, f"card {cid}.headline repeats what the card already shows above it; write a line about it instead")
    card = lambda k: copy.get(k) if isinstance(copy.get(k), dict) else {}
    if "dlp" in copy and card("dlp").get("principle") not in DLPS:
        add("dlp", "dlp principle not one of the four DLPs")
    if "cohort" in copy and card("cohort").get("match") not in COHORT_MATCHES:
        add("cohort", "cohort match not one of Axe/Blue/Gold/Oski")
    if "wacky_event" in copy:
        candidates = (stats.get("wacky_event") or {}).get("candidates") or []
        if card("wacky_event").get("pick") not in candidates:
            add("wacky_event", "wacky_event pick is not one of the candidate titles")
    if "share" in copy and not isinstance(card("share").get("promotion"), str):
        add("share", "share card missing promotion")
    elif "share" in copy:
        promo = card("share")["promotion"]
        if len(promo) > 40 or len(promo.split()) > 6 or not JOB_TITLE.search(promo):
            add("share", "share promotion must be a short playful job title (like 'Chief Coffee-Chat Officer'), max six words")
    return out


def validate_copy(copy: dict, stats: dict) -> list[str]:
    return [p for ps in card_problems(copy, stats).values() for p in ps]


def problem_kind(p: str) -> str:
    """Content-free category for logs."""
    for key, kind in (("digit", "digit"), ("number word", "number_word"), ("person's name", "name"), ("placeholder", "placeholder"),
                      ("email", "email"), ("repeats", "repeat"), ("comparison", "comparison"), ("promotion", "promotion"), ("budget", "budget")):
        if key in p:
            return kind
    return "structure"
