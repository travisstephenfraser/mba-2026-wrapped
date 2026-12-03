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

TIME_RE = re.compile(r"\b\d{1,2}:\d{2}\b")
NUM_RE = re.compile(r"\d[\d,]*(?:\.\d+)?%?")
PH_RE = re.compile(r"\{(\w+)\}")


def _forms(x):
    out = set()
    if isinstance(x, bool) or x is None:
        return out
    if isinstance(x, (int, float)):
        for v in {int(x), round(x)}:
            out |= {str(v), f"{v:,}"}
        out.add(f"{x:.1f}")
        if float(x).is_integer():
            out.add(str(int(x)))
    return out


def _walk(obj, key=None):
    if isinstance(obj, dict):
        for k, v in obj.items():
            yield from _walk(v, k)
    elif isinstance(obj, list):
        for v in obj:
            yield from _walk(v, key)
    else:
        yield key, obj


def allowed_numbers(stats: dict) -> set[str]:
    allowed = {"2026"}
    for key, v in _walk(stats):
        if key in ("week_of", "date") and isinstance(v, str):
            y, m, d = v.split("-")
            allowed |= {y, m, d, str(int(m)), str(int(d))}
        elif key == "end_local" and isinstance(v, str):
            allowed |= {v, v.lstrip("0") or "0"}
        elif key == "share_pct":
            allowed |= _forms(v) | {f"{f}%" for f in _forms(v)}
        elif key == "titles" and isinstance(v, str):
            allowed |= set(NUM_RE.findall(v)) | set(TIME_RE.findall(v))
        else:
            allowed |= _forms(v)
    return allowed


def _numbers_in(text: str) -> list[str]:
    text = PH_RE.sub(" ", text)  # {company_1} is a placeholder, not the number 1
    times = TIME_RE.findall(text)
    rest = TIME_RE.sub(" ", text)
    return times + [n.rstrip(",") for n in NUM_RE.findall(rest)]


def validate_copy(copy: dict, stats: dict) -> list[str]:
    problems = []
    allowed = allowed_numbers(stats)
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
            for n in _numbers_in(v):
                if n not in allowed:
                    problems.append(f"card {cid}.{f}: number {n} not in stats")
            for ph in PH_RE.findall(v):
                if ph not in PLACEHOLDERS:
                    problems.append(f"card {cid}.{f}: unknown placeholder {{{ph}}}")
            if EMAIL_RE.search(v):
                problems.append(f"card {cid}.{f}: contains an email address")
    if "dlp" in copy and copy["dlp"].get("principle") not in DLPS:
        problems.append("dlp principle not one of the four DLPs")
    if "cohort" in copy and copy["cohort"].get("match") not in COHORT_MATCHES:
        problems.append("cohort match not one of Axe/Blue/Gold/Oski")
    if "share" in copy and not isinstance(copy["share"].get("promotion"), str):
        problems.append("share card missing promotion")
    return problems
