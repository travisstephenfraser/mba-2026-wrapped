"""Validates Claude's card copy against the stats it was given. Any invented number is a defect."""
import re

CARD_IDS = ["cover", "class_hours", "coffee_chats", "busiest_week", "latest_night", "b2b_streak",
            "top_classmate", "jargon", "career_genre", "partiful", "cohort", "dlp", "share"]
STAT_CARDS = {"class_hours", "coffee_chats", "busiest_week", "latest_night", "b2b_streak",
              "top_classmate", "jargon", "career_genre", "partiful"}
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


def validate_copy(copy: dict, stats: dict) -> list[str]:
    problems = []
    names = name_candidates(stats.get("titles"))
    for cid in REQUIRED_CARDS:
        if cid not in copy:
            problems.append(f"missing card {cid}")
    for cid, c in copy.items():
        if cid not in CARD_IDS:
            problems.append(f"unknown card {cid}")
            continue
        if cid in STAT_CARDS and cid not in stats:
            problems.append(f"card {cid} has no stat behind it")
        if not isinstance(c, dict):
            problems.append(f"card {cid} is not an object")
            continue
        for f in FIELDS:
            if not isinstance(c.get(f), str):
                problems.append(f"card {cid} missing field {f}")
        for f, v in c.items():
            if not isinstance(v, str):
                continue
            bare = PH_RE.sub(" ", v).replace("2026", " ")  # placeholders and the year aren't stats
            if DIGIT_RE.search(bare) or "%" in bare or "#" in bare:
                problems.append(f"card {cid}.{f}: contains a digit; numbers are shown separately, write around them")
            m = NUMBER_WORDS.search(bare)
            if m:
                problems.append(f"card {cid}.{f}: number word '{m.group(0)}'; numbers are shown separately")
            for w in re.findall(r"\b[A-Z][a-z]+\b", bare):
                if w in names:
                    problems.append(f"card {cid}.{f}: '{w}' looks like a person's name from a calendar title")
            for ph in PH_RE.findall(v):
                if ph not in PLACEHOLDERS:
                    problems.append(f"card {cid}.{f}: unknown placeholder {{{ph}}}")
            if EMAIL_RE.search(v):
                problems.append(f"card {cid}.{f}: contains an email address")
    card = lambda k: copy.get(k) if isinstance(copy.get(k), dict) else {}
    if "dlp" in copy and card("dlp").get("principle") not in DLPS:
        problems.append("dlp principle not one of the four DLPs")
    if "cohort" in copy and card("cohort").get("match") not in COHORT_MATCHES:
        problems.append("cohort match not one of Axe/Blue/Gold/Oski")
    if "share" in copy and not isinstance(card("share").get("promotion"), str):
        problems.append("share card missing promotion")
    return problems
