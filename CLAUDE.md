# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

**MBA 2026 Wrapped (unofficial)**: a Spotify/Granola-Wrapped-style story deck of a Haas MBA student's 2026, built from their own Google Calendar and sent-mail headers. Live at https://mba-wrapped.vercel.app. The repo directory is still named `haas-wrapped`; the product deliberately avoids "Haas" in its name and uses no Haas or Berkeley logo (brand policy).

Spec (authoritative, revised many times): `docs/superpowers/specs/2026-12-02-haas-wrapped-design.md`. Plan: `docs/superpowers/plans/2026-12-02-haas-wrapped.md`. Known-answer anchor: `docs/calibration.md`.

## Commands

```bash
# setup (Homebrew Python 3.14)
/opt/homebrew/bin/python3 -m venv .venv && .venv/bin/pip install -r requirements-dev.txt

# tests: no npm, no deps; Node 26's built-in runner (a bare directory arg doesn't work, use the glob)
node --test 'tests/js/*.test.mjs'
node --test --test-name-pattern 'classHours' 'tests/js/*.test.mjs'   # single JS test
.venv/bin/pytest tests/py -q
.venv/bin/pytest tests/py -q -k no_digits                              # single Python test

# local dev: Flask serves public/ too. .env holds GOOGLE_CLIENT_ID and ANTHROPIC_API_KEY.
set -a && . ./.env && set +a && .venv/bin/flask --app api.index run --port 3000 --debug
# http://localhost:3000/?fixture=1  -> deck from public/fixtures/stats.json (no Google sign-in)
# http://localhost:3000/?debug=1    -> after sign-in, the local-only calibration view before the deck

# deploy (Vercel CLI, project mba-wrapped)
vercel deploy --prod --yes
```

Env vars live on Vercel production only. Changing one requires a redeploy. Pipe secrets in (`grep '^KEY=' .env | cut -d= -f2- | vercel env add KEY production`) rather than passing them as CLI arguments.

## Architecture

**The browser does all the data work; the server only writes words.**

1. `public/app.js` orchestrates onboarding (a disclaimer that states exactly what is read and sent, plus a cohort picker), sign-in, fetching, stats, copy and rendering.
2. `public/js/auth.js`: Google Identity Services token client with read-only `calendar.readonly` + `gmail.readonly`.
   - It is prepared before the click, so `requestAccessToken` runs synchronously inside the tap (Safari blocks the popup otherwise).
   - The token stays in memory and is revoked after fetching. It never goes to our server.
3. `public/js/google.js` fetches straight from Google in the browser:
   - **Calendar:** every *selected* calendar. Each event is tagged `ownCalendar` (primary or owner).
   - **Gmail:** only `in:sent`. Counts come from Gmail *search*, not reads: the sent total (listing IDs), each jargon phrase (`threads.list` with every variant ORed as `subject:"…"`, so a reply chain counts once), and emails to each top classmate candidate (`{to:x cc:x}`). Only the newest 500 messages are read (`format=metadata`, To/Cc/Date/Subject), for the career persona. The body and `snippet` are never kept. `fetchGmailSignals` reports `failed` parts, and those cards drop.
   - **Reference path:** `fetchSentHeaders` reads every sent message. Only `?debug=1` runs it, and `debug.js#methodComparison` shows search vs full read per card. That comparison is the calibration for the search path.
   - **Gmail limits:** reads are paced at 25 ms with at most 5 in flight. Gmail returns throttling as **403 `rateLimitExceeded` / `userRateLimitExceeded`** as well as 429, and both are retried with jittered backoff.
   - **Completeness:** a `diag` object records listed, read, failed, statuses and reasons. `isGmailIncomplete` (≥2% failed) drops email-based cards.
4. `public/js/stats/*` holds the pure stat functions, and `stats/index.js#buildStats` splits the results:
   - `public` may leave the browser: counts, dates, buckets, cohort, and scrubbed calendar titles.
   - `private` fills placeholders locally: first name, top classmate, companies.
   - Each card is computed in its own `attempt()`. A throw (`DegenerateStatError`), null or 0 drops the card into `dropped` with a reason instead of showing a wrong number.
5. `api/index.py` (`POST /api/copy`):
   - Validates the body's shape and size (64 KB, ≤300 titles of ≤150 chars, typed stats, no email addresses) and rate-limits at 30/min per IP.
   - Calls Claude through `api/_claude_copy.py` (`claude-sonnet-5-5`, effort medium, JSON-schema structured output, `fallbacks="default"`, 20 s timeout, 1 SDK retry).
   - Validates with `api/_copy_check.py`, retries once with the problems listed if time allows, then falls back to `api/_templates.py`.
   - Logs one content-free JSON line per request (`source`, attempts, problems, seconds).
6. `public/js/copy.js#getCopy`: any failure (non-200, bad JSON, 45 s timeout) falls back to `cards.js#localCopy`, so a finished scan is never lost.
7. `public/js/cards.js` renders the deck. `public/js/share.js` draws the 1080×1920 PNG on a canvas. `public/js/progress.js` is the loading screen with the ETA.

### Invariants that are easy to break

- **Card numbers come only from stats** (`cards.js#statFor`, and `share.js` for the PNG). Claude's copy may contain **no digits, number words, `%`, `#` or multipliers**, and `validate_copy` enforces this. Don't reintroduce numbers into prompts, templates or the validator's allowlist.
- **Privacy split:** only `PublicStats` keys are sent, and `api/index.py` rejects unknown keys.
  - `stats/index.js#cleanTitles` scrubs titles before they leave the browser: names after `w/` or `with`, parentheticals, phone numbers, passwords, links, email addresses (Unicode-aware, plus obfuscated "at/dot" forms), sensitive events, and titles from unanswered invites or other people's calendars.
  - Subjects and event descriptions stay local. Descriptions are only pattern-tested, for Partiful links.
  - Text from connectors or Claude is always set with `textContent`.
- **"Attending" vs "notDeclined"** (`stats/calendar.js`):
  - Meeting stats use `attending()`: not declined, not an unanswered invite, and not a no-response event on a calendar the user doesn't own.
  - Class hours and Partiful use the looser `notDeclined()`, because bCourses and Partiful feeds are subscribed calendars.
- **Class rule:** the same title on ≥4 distinct weeks, 45 min–6 h sessions, sounds like a class (course code, Haas room code, campus building, or subject word), and doesn't match `NOT_CLASS` (office hours, meeting, club, team, board, info session…). Two series in the same slot count once.
- **Jargon variants live in one list** (`stats/jargon.js#PHRASES`). It builds both the local pattern and the Gmail query, so add spellings there and never in one place only. Gmail matches whole words, not stems.
- **Top classmate needs both** shared meetings (calendar) and emails (search counts), per Travis 2026-12-03. **Career persona** (`stats/archetype.js`): five personas scored from company domains and keywords. The ids are duplicated in `api/_personas.py`, and a test keeps the two lists identical.
- **Partners in crime, clique, wackiest event** (`stats/crew.js`, `stats/wacky.js`):
  - Runners-up partners clear the same bar as the top classmate. Each partner's `vibe` comes from the titles of the small meetings you shared (a series counts once). Only vibe ids and counts go public; names (`also_partners`, `clique`) stay in `private`. Vibe ids are duplicated in `api/_vibes.py`, and a test keeps the two lists identical.
  - The clique is calendar-only: greedy from the pair seen together most in group meetings (you plus 2+ classmates, ≤8 people), growing while the whole group still met ≥3 times. Every meeting counts, each week of a series included (keyed by iCalUID + start), so a weekly core team is found. Runners-up partners need ≥2 shared meetings.
  - The wacky shortlist (≤5) is scrubbed with the same `stats/scrub.js#scrubTitle` as `cleanTitles`, from attended, non-recurring, non-sensitive events. The card is opt-in (onboarding checkbox, off by default; off means nothing is shortlisted or sent) because it can pick a party title. Titles with someone's name (possessive or "Sam & Ana") never make the shortlist, opted in or not; birthdays aren't scored. Claude's `pick` is a schema enum of those titles and `validate_copy` checks membership; `pick` is the one copy field exempt from the digit and name checks, because it is the user's own title, not written copy.
- **Partiful has no API.** It's detected from `partiful.com/e/` links in descriptions. There is no "hosted" count: Partiful's "Add to calendar" makes the user the organizer of their copy.
- **Latest night** uses the event's own time zone only when the user organized the event; otherwise the primary calendar's zone.
- **Vercel layout:** helper modules in `api/` are underscore-prefixed (`_*.py`) so Vercel doesn't turn each one into a function. `api/index.py` puts the repo root on `sys.path`. Don't add a `/api/(.*)` rewrite to `vercel.json`: Vercel's Flask preset already routes to the app, and a rewrite makes Flask return 404s. `.vercelignore` keeps `.env`, `feed/`, tests and docs out of uploads.

## Working conventions

- **The repo is public** so users can audit data handling. `bash scripts/privacy-scan.sh` (also CI on every push and PR) fails on secrets, real Partiful links, tracked user-data files, or non-noreply commit emails, across tree and history. Never commit real calendar or mail data: tests and screenshots use synthetic names (`?fixture=1`). Commits use the GitHub noreply email (repo-local git config).

- Changes to stats go test-first. The regression suites for the independent measurement audit and the code review are `tests/js/audit-*.test.mjs` and the `CR*`-named tests; keep them green.
- Verify heuristic changes against real data with `?debug=1`. It lists, by title, every repeated series with whether it counted as class and why, plus coffee chats, Partiful, jargon, top-classmate candidates, the Gmail read diagnostics, and dropped cards.
- Calibration (`docs/calibration.md`) is the launch gate. Only the owner's account has been hand-checked so far; record real numbers for 2–3 other students before sharing widely.
