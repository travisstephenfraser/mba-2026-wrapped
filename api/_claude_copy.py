"""One Claude call per wrap: counts + calendar titles in, themed card copy (JSON) out. Nothing is logged."""
import json

import anthropic

from api._copy_check import DLPS, COHORT_MATCHES, STAT_CARDS, CARD_IDS
from api._personas import PERSONAS, MEANINGS
from api._vibes import MEANINGS as VIBE_MEANINGS

MODEL = "claude-sonnet-5-5"

SYSTEM = """You write the card copy for an unofficial, student-made "Wrapped" of a UC Berkeley Haas MBA student's 2026.

Voice: witty, warm, tongue-in-cheek Berkeley/Haas insider. Fair game: Oski, Go Bears, Chou Hall, recruiting season, case prep, \
the four full-time cohorts (Axe, Blue, Gold, Oski), the Defining Leadership Principles. Think Spotify Wrapped meets a roast from \
a friend who likes you. Never mean. Never mock or single out a person named in a calendar title; refer to people only through \
placeholders.

You receive a JSON object of stats and up to 300 calendar event titles. Use the titles to find themes the way a friend reading \
your calendar would: a signature move, a hill you'd die on, a running joke, how the year changed. Weave those into the kickers, \
bodies and stickers of the stat cards.

Hard rules:
- Write NO numbers at all: no digits, no number words (seven, a dozen, twice), no "3x", "#1", "%", or times. Each card's \
number is displayed separately right above your text, so write around it ("That's a lot of coffee.").
- You see this one student's year and nobody else's: never compare them with other people ("nobody else", "more than \
anyone", "the rest of the class").
- Never write a person's name. Refer to courses by their topic, not their course codes.
- Names and companies only through these placeholders: {first_name}, {top_classmate}, {company_1}, {company_2}, {company_3}. \
No other braces.
- No email addresses.
- Write exactly one card for each id the schema allows, and no others.
- kicker: a short lead-in tag (under 8 words). headline: big and punchy (under 10 words). body: 1-2 sentences, 30 words at most (it has to fit on a phone). \
sticker: 1-4 words, ALL CAPS.
- The card's value (a name, a phrase, a persona, a principle, a cohort) and its label are already drawn big above your text. \
The headline must never just repeat them; write a line ABOUT the value instead ("Group project soulmates", not "{top_classmate}").
- Every body needs one concrete, tongue-in-cheek detail, not a generic line: a theme from their calendar titles, the runner-up \
phrase in jargon.top, the runner_up persona as a secret side quest, a {company_1} placeholder, how late their latest night ran \
(in words: "well past midnight", never a time), the month of their busiest week (never a date). Specific beats clever.
- cohort_match: which cohort's energy the year matches (may differ from the student's own cohort, for the joke).
- dlp_principle: the one Defining Leadership Principle the year most embodies; the body says why in one line.
- jargon (if present): business-speak phrases counted from their email subject lines and calendar titles; top[0] is their \
signature phrase. Roast it lovingly (think consulting-speak bingo); quote the phrase, never invent others.
- coffee_chats: every real meeting with other people (1:1s, coffee chats, team syncs, check-ins, interviews, coaching, office \
hours); call it "meetings & coffee chats", never just coffee chats.
- career_genre (if present): their career persona, named above the text; genre is its id. \
{personas} Riff on that persona (and the runner_up, if any, as a secret side quest); never say "genre" or the id.
- partiful (if present): Partiful events that reached their Google Calendar (not proof they went, and never claim they \
hosted). Party-animal energy, never judgy about who partied less.
- top_classmate (if present): their partner in crime, named on the card. vibe is what most of their shared meetings were \
({vibes}); riff on it ("a foxhole forged in deck reviews"). also = runner-up partners, already named on the card: you may \
nod to "the rest of the crew" but never name or count them.
- clique (if present): a small crew of classmates who kept turning up together in group meetings; their names are drawn on \
the card. vibe says what those gatherings mostly were. Squad energy; never guess who they are.
- wacky_event (if present): candidates is a shortlist of the user's own one-off calendar events whose titles sounded \
wacky. Set wacky_pick to the single wackiest one, copied exactly; it is drawn big above your text. Roast it lovingly, like a \
friend who saw it on their calendar. Never imply anything embarrassing, risky or sensitive about it.
- promotion (for the share card): a playful unofficial job title (e.g. "Chief Coffee-Chat Officer")."""
SYSTEM = SYSTEM.replace("{personas}", "Personas: " + "; ".join(f"{k} = {v} ({MEANINGS[k]})" for k, v in PERSONAS.items()) + ".")
SYSTEM = SYSTEM.replace("{vibes}", "; ".join(f"{k} = {v}" for k, v in VIBE_MEANINGS.items()))


def copy_schema(stats: dict) -> dict:
    """One array of identical card items plus a few top-level choices. Strict structured outputs compile the schema to
    a grammar with a size limit, and one object per card hit it at 14 cards (every wrap fell back to templates,
    2026-12-04). This shape stays the same size however many cards there are."""
    ids = [cid for cid in CARD_IDS if cid not in STAT_CARDS or cid in stats]
    text = lambda: {"type": "string"}
    item = {"type": "object", "properties": {"id": {"type": "string", "enum": ids}, "kicker": text(), "headline": text(),
                                             "body": text(), "sticker": text()},
            "required": ["id", "kicker", "headline", "body", "sticker"], "additionalProperties": False}
    props = {"cards": {"type": "array", "items": item},
             "cohort_match": {"type": "string", "enum": COHORT_MATCHES},
             "dlp_principle": {"type": "string", "enum": DLPS},
             "promotion": text()}
    if "wacky_event" in stats:
        props["wacky_pick"] = {"type": "string", "enum": list(stats["wacky_event"]["candidates"])}
    return {"type": "object", "properties": props, "required": list(props), "additionalProperties": False}


# Where each top-level choice lands in the card format the rest of the server and the browser use.
EXTRAS = {"cohort_match": ("cohort", "match"), "dlp_principle": ("dlp", "principle"), "promotion": ("share", "promotion"),
          "wacky_pick": ("wacky_event", "pick")}


def cards_to_copy(raw: dict) -> dict:
    """{"cards": [{"id": ...}, ...], "cohort_match": ...} -> {"cover": {...}, "cohort": {..., "match": ...}}.
    The first card for an id wins; a missing card is filled from templates by the endpoint."""
    copy = {}
    for c in raw.get("cards") or []:
        if isinstance(c, dict) and isinstance(c.get("id"), str) and c["id"] not in copy:
            copy[c["id"]] = {k: c.get(k) for k in ("kicker", "headline", "body", "sticker")}
    for key, (cid, field) in EXTRAS.items():
        if cid in copy and key in raw:
            copy[cid][field] = raw[key]
    return copy


_client = None


def _get_client():
    global _client
    if _client is None:
        _client = anthropic.Anthropic(timeout=20, max_retries=1)  # the user is watching a spinner
    return _client


def generate_copy(stats: dict, problems: list[str] | None = None) -> dict:
    content = "Stats:\n" + json.dumps(stats, sort_keys=True)
    if problems:
        content += "\n\nYour previous copy failed these checks; fix every one:\n- " + "\n- ".join(problems)
    response = _get_client().beta.messages.create(
        model=MODEL,
        max_tokens=16000,
        betas=["server-side-fallback-2026-07-01"],
        fallbacks="default",
        system=SYSTEM,
        output_config={"effort": "medium", "format": {"type": "json_schema", "schema": copy_schema(stats)}},
        messages=[{"role": "user", "content": content}],
    )
    if response.stop_reason in ("refusal", "max_tokens"):
        raise RuntimeError(f"claude stop_reason={response.stop_reason}")
    text = next(b.text for b in response.content if b.type == "text")
    return cards_to_copy(json.loads(text))
