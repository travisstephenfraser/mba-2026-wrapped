# MBA 2026 Wrapped (unofficial)

[![ci](https://github.com/travisstephenfraser/mba-2026-wrapped/actions/workflows/ci.yml/badge.svg)](https://github.com/travisstephenfraser/mba-2026-wrapped/actions/workflows/ci.yml)

**A Spotify-Wrapped-style story deck of an MBA student's year, computed in their own browser from read-only Google Calendar and sent-mail headers.**

MBA 2026 Wrapped turns a Berkeley Haas MBA student's 2026 into a tap-through deck: hours in class, meetings and coffee chats, busiest week, latest night, back-to-back streak, partners in crime (with the vibe of your meetings), your clique, signature business-speak phrase, career genre, Partiful events, your wackiest event, cohort energy, and a Defining Leadership Principle match. It ends with a shareable 1080×1920 PNG. It is for Haas classmates, who sign in with their berkeley.edu Google account.

The idea that shaped it: **the browser does all the data work, and the server only writes words.** Every number on a card is computed client-side from the user's own data. Claude writes the jokes around the numbers and is forbidden from writing numbers at all; a validator rejects any digit or number word. Names, email addresses, subject lines and event descriptions never leave the browser.

Status: live pilot. Unofficial and student-made; not affiliated with or endorsed by UC Berkeley Haas. **The code is public so anyone can check exactly what the app does with their data**: start with [Authentication and data handling](#authentication-and-data-handling) and `public/js/stats/index.js`.

The project was built with Claude Code (commits carry a `Co-Authored-By` trailer). Agents working in this repo should start with [`CLAUDE.md`](CLAUDE.md).

**Live app: https://mba-wrapped.vercel.app** · API health: https://mba-wrapped.vercel.app/api/health

```
Frontend  Vanilla ES modules, no build step, no npm dependencies
Backend   Flask 3.1 on Vercel's Python runtime (one endpoint calls Claude)
Auth      Google Identity Services, read-only Calendar + Gmail scopes (Internal app, berkeley.edu)
AI        Claude Sonnet 5.5 via the Anthropic Python SDK, structured JSON output
Tests     157 passing, 0 skipped (126 JS via node --test, 31 Python via pytest), plus a CI privacy scan
Checked   2026-12-02: live URL answered HTTP 200
```

## Contents

- [Product walkthrough](#product-walkthrough)
- [Features](#features)
- [Technology stack and why](#technology-stack-and-why)
- [Architecture](#architecture)
- [Authentication and data handling](#authentication-and-data-handling)
- [Secrets](#secrets)
- [Local setup](#local-setup)
- [Environment variables](#environment-variables)
- [Tests](#tests)
- [Deployment](#deployment)
- [Cost](#cost)
- [Known limitations and what I would do next](#known-limitations-and-what-i-would-do-next)
- [Credits](#credits)
- [License](#license)
- [Contributing](#contributing)

## Product walkthrough

1. ![Onboarding](docs/screenshots/01-onboarding.png) The disclaimer states what is read, where it goes, and the limits before sign-in is enabled.
2. ![Loading](docs/screenshots/02-loading.png) A real progress bar with a measured time estimate while Gmail headers are read.
3. ![Stat card](docs/screenshots/03-stat-card.png) The big number comes from the stats; Claude's copy around it contains no digits.
4. ![Share image](docs/screenshots/04-share-png.png) The 1080×1920 share PNG; classmate names are off unless the user opts in.
5. ![Calibration view](docs/screenshots/05-debug.png) `?debug=1` shows, by title, which events counted toward each stat and why.

Screenshots use the `?fixture=1` sample data and synthetic events; no real student data appears.

## Features

- Read-only Google sign-in. The access token stays in memory and is revoked once fetching finishes.
- Stats computed in the browser: class hours, meetings and coffee chats, busiest week, latest night, back-to-back streak, partners in crime and their meeting vibes, clique, career genre, signature phrase, Partiful events, wackiest-event shortlist.
- Claude-written, Berkeley-flavored card copy with a template fallback; a finished scan is never lost to a copy failure.
- A shareable 1080×1920 PNG drawn on a canvas, with classmate names off by default.
- A loading screen with a measured time estimate and rotating corporate-speak quips.
- A local-only `?debug=1` calibration view and a `?fixture=1` sample-data mode.

## Technology stack and why

| Layer | Choice | Why |
|---|---|---|
| Frontend | Vanilla ES modules, no bundler | The page is small. A framework or build step would add weight and install surface with no payoff. Pure stat functions run unchanged in `node --test`. |
| Data access | Google Calendar and Gmail REST, called from the browser | Raw calendar and mail data never reach our server, so the privacy claim is structural rather than promised. It also avoids serverless timeouts on a year of mail. |
| Auth | Google Identity Services token client, Internal OAuth app | Internal to the berkeley.edu org: no Google verification, no 100-user testing cap. Token-only (no backend session) because nothing is stored. |
| Backend | Flask on Vercel Python | One endpoint. Flask rather than a Node backend because the copy validator and its tests are compact in Python. |
| AI | Claude Sonnet 5.5, medium effort, JSON schema output | Measured faster and punchier than Haiku 5.5 at about 10× Haiku's cost, roughly $0.025 per wrap (see [Cost](#cost)). Opus was rejected as overkill. |
| Tests | `node --test` and pytest | Built-in Node runner, so no npm dependencies. pytest for the endpoint and validator. |
| Hosting | Vercel | Static files on the CDN plus one Python function, deployed from the CLI. |

## Architecture

```
 Student's browser (trusted with their own data)                     │  Vercel (untrusted with raw data)
                                                                      │
  Google Identity Services ──token (memory only)──┐                   │
                                                   ▼                   │
  googleapis.com ◄── Calendar events, sent-mail To/Cc/Date/Subject ───┤
                                                   │                   │
                     public/js/stats/* (pure)      ▼                   │
         ┌──────────── buildStats ────────────────────┐               │
         │ private: names, companies (fill placeholders locally)       │
         │ public:  counts, dates, cohort, scrubbed titles ────────────┼──► POST /api/copy (api/index.py)
         └────────────────────────────────────────────┘               │      shape/size/email checks, rate limit
                                                                      │      Claude Sonnet 5.5 (api/_claude_copy.py)
  cards.js: numbers from stats + copy  ◄── card copy JSON ────────────┼────  validate_copy → retry once → templates
  share.js: 1080×1920 PNG                                             │      one content-free log line per request
```

`public/app.js` orchestrates the flow. `public/js/google.js` fetches and paces Gmail reads (at most 5 in flight, about 40 per second, jittered retries on 429 and on Gmail's rate-limit 403s). It records a read diagnostic, and email-based cards drop when 2% or more of reads fail.

### The design decision worth explaining

Card numbers render from the stats, never from the model. An earlier version let Claude write numbers and checked them against an allowlist. An independent audit showed swapped, off-by-one, and spelled-out numbers getting through. Now `cards.js#statFor` renders every number (the PNG reads the same stats), and `api/_copy_check.py` rejects any digit, number word, `%`, `#`, or multiplier in the copy.

What this does not claim: the stats themselves are heuristics. "Class", "meeting" and "career genre" are inferred from titles, attendees, durations and domains. They have been hand-checked against one student's calendar only (see [Known limitations](#known-limitations-and-what-i-would-do-next)).

Not in this project: database, user accounts, stored data.

## Authentication and data handling

Ownership rule: there is nothing to own. The app stores no user data; each wrap is computed and shown in the student's own browser session.

- **Scopes:** `openid email profile calendar.readonly gmail.readonly`. No write scopes.
- **Read:** Calendar events, and the To/Cc/Date/Subject headers of mail the user sent in 2026. Bodies, Gmail's `snippet`, and received mail are never read.
- **Sent to the server:** only the `PublicStats` object. That is counts, dates, the self-reported cohort, up to 300 calendar titles, and the top 5 business-speak phrase counts. Unknown keys are rejected.
- **Scrubbed from titles in the browser:** names after `w/` or `with`, parentheticals, phone numbers, passwords, links, email addresses in any form, sensitive events (therapy, doctor, lawyer…), and titles from unanswered invites or other people's calendars.
- **Server-side backstops:** the server rejects any body containing an email address. Copy that repeats a name found next to a separator in a title is rejected.
- **Falsification:** with the title scrub disabled on a scratch copy, the privacy test fails (see [Tests](#tests)).

## Secrets

| Name | Where it lives | Safe in the browser? |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Vercel env, served to the page by `/api/health` | Yes: OAuth client IDs are public by design |
| `ANTHROPIC_API_KEY` | Vercel env, read only by `api/_claude_copy.py` | No: server-only, never sent to the client |

The Google access token is held in browser memory, sent only to googleapis.com, and revoked after fetching. It never reaches this app's server.

**Enforced in CI:** `scripts/privacy-scan.sh` runs on every push and pull request (`.github/workflows/ci.yml`) and fails the build when the tree or full history contains a secret-like string, a real Partiful event link, a tracked user-data file (`.env`, `.ics`, `.mbox`, `.har`, recordings, databases, `feed/`), or a non-noreply commit email. A grep error fails the scan rather than passing it. `.gitignore` blocks the same file types locally.

## Local setup

Requires Python 3.10+ (developed on 3.14) with `pip`, and Node 22+ (developed on 26, for `node --test` with a glob). There are no npm packages.

```bash
git clone https://github.com/travisstephenfraser/mba-2026-wrapped.git
cd mba-2026-wrapped
python3 -m venv .venv
.venv/bin/pip install -r requirements-dev.txt
node --test 'tests/js/*.test.mjs' && .venv/bin/pytest tests/py -q
cp .env.example .env        # fill in GOOGLE_CLIENT_ID and ANTHROPIC_API_KEY
set -a && . ./.env && set +a
.venv/bin/flask --app api.index run --port 3000 --debug
# open http://localhost:3000/?fixture=1 for the sample deck (no Google needed)
```

Real sign-in needs a Google OAuth web client whose authorized JavaScript origins include `http://localhost:3000`. Without an Anthropic key, the deck renders template copy.

## Environment variables

See [`.env.example`](.env.example).

| Name | Where | Purpose |
|---|---|---|
| `GOOGLE_CLIENT_ID` | Server env, passed to the client | Google Identity Services web client for sign-in |
| `ANTHROPIC_API_KEY` | Server only | Claude calls for card copy |

## Tests

```bash
node --test 'tests/js/*.test.mjs'     # 126 tests
.venv/bin/pytest tests/py -q          # 31 tests
```

157 passing, 0 skipped, all hermetic: no network and no credentials. Google and Claude are stubbed.

| File | What it proves |
|---|---|
| `tests/js/calendar.test.mjs` | Calendar stats: class cadence rule, busiest week by Monday, latest night past midnight in the calendar's zone, back-to-back streak |
| `tests/js/meetings.test.mjs` | Meetings count group syncs, organizer-only invites, booking-tool copies and HSA bookings; talks, parties, classes and personal blocks do not |
| `tests/js/people.test.mjs` | Top classmate scoring and its degeneracy guard; career genre and company names |
| `tests/js/crew.test.mjs` | Meeting vibes from shared titles; the clique's greedy grouping, thresholds and tie-breaks |
| `tests/js/wacky.test.mjs` | Wacky-event scoring and the shortlist: attended one-offs only, scrubbed like every title that leaves |
| `tests/js/build-stats.test.mjs` | The public/private split: no email, domain or classmate name in `public`; dropped cards carry reasons |
| `tests/js/google.test.mjs` | Fetchers: recurring instances kept, cross-calendar duplicates merged, 429/403 retries with jitter, pacing, read diagnostics, ownership flags |
| `tests/js/jargon.test.mjs` | Business-speak counting and the template guard |
| `tests/js/cards.test.mjs` | Placeholder filling, card order, `statFor` numbers from stats, digit-free local copy |
| `tests/js/share.test.mjs` | Share tiles: names off by default, brand colors, promotion placeholders |
| `tests/js/progress.test.mjs` | Time estimate capped at the paced read rate; quip rotation |
| `tests/js/copy-client.test.mjs` | Copy fetch falls back to local copy on timeout, non-200 or bad JSON |
| `tests/js/auth.test.mjs` | Sign-in calls `requestAccessToken` synchronously inside the tap (Safari popup rule) |
| `tests/js/debug.test.mjs` | Calibration report groups classes, meetings, Partiful and domains by title |
| `tests/js/audit-*.test.mjs` | Regressions from the independent measurement audit: calendar, people, privacy |
| `tests/py/test_copy_check.py` | Validator rejects digits, number words, unknown placeholders, emails and title names; fallback copy is digit-free and valid |
| `tests/py/test_copy_endpoint.py` | Endpoint: Claude vs fallback, input caps, malformed bodies, rate limit, retry budget, timeouts, no-content logging |
| `tests/py/test_crew_copy.py` | Partner, clique and wacky-event cards: shape checks, vibe lists match the browser, the pick must be a candidate |
| `tests/py/test_health.py` | Health endpoint and client-ID serving |

```console
$ node --test 'tests/js/*.test.mjs'
ℹ tests 126
ℹ pass 126
ℹ fail 0
ℹ skipped 0
ℹ todo 0
$ .venv/bin/pytest tests/py -q
31 passed in 0.50s
```
(Output trimmed to the summary lines.) CI runs both suites on Node 24 and Python 3.12, plus the privacy scan.

**Privacy scan plants.** In a throwaway clone, each leak type was planted alone. The scan failed for the stated reason every time and passed again once the plant was removed:

| Plant | Scan result |
|---|---|
| fake Anthropic-style key in a tracked file | fail: secret-like strings in tree |
| same key committed, then deleted (history only) | fail: secret or real event link in git history |
| real-looking Partiful invite link | fail: real Partiful event links in tree |
| force-added `.env` | fail: forbidden files tracked |
| force-added `.ics` calendar export | fail: forbidden files tracked |
| commit with a personal email address | fail: non-noreply commit emails |

**Falsification.** Each guard was disabled on a scratch copy of the repo, never in the working tree, and the suite was run:

```console
# no-digits guard in api/_copy_check.py disabled
FAILED tests/py/test_copy_check.py::test_flags_any_digit_even_if_true
FAILED tests/py/test_copy_check.py::test_flags_number_words_multipliers_and_ranks
FAILED tests/py/test_copy_endpoint.py::test_wrong_number_twice_falls_back
FAILED tests/py/test_copy_endpoint.py::test_retry_is_skipped_when_the_first_call_used_the_time_budget
4 failed, 27 passed

# title scrub in public/js/stats/index.js disabled
✖ F4: titles lose names after w/ or with, parentheticals, phones, passwords, links and emails of every shape
ℹ pass 125
ℹ fail 1
```

## Deployment

1. Create a Google Cloud project, enable the Gmail and Calendar APIs, and set the OAuth consent screen to **Internal**. Add the five scopes above. Create a web client and add your production URL as an authorized JavaScript origin.
2. Run `vercel link`. Then add `GOOGLE_CLIENT_ID` and `ANTHROPIC_API_KEY` to the production environment. Pipe values in, for example `grep '^NAME=' .env | cut -d= -f2- | vercel env add NAME production`, so they stay out of shell history.
3. Run `vercel deploy --prod`.
4. Verify: `/api/health` returns the client ID, and a sample-data run (`/?fixture=1`) gets copy with `"source": "claude"`.

**The step that is easy to miss:** environment variable changes only take effect on the next deploy. A rotated or removed key leaves production silently serving template copy. The per-request log line in Vercel shows it as `"source": "fallback"`. Also, do not add an `/api/(.*)` rewrite to `vercel.json`: Vercel's Flask preset already routes requests to the app, and a rewrite makes Flask return 404s.

## Cost

| Model | Measured per wrap | Per 100 wraps |
|---|---|---|
| Claude Sonnet 5.5, medium (in use) | about $0.025, 11.5 s | about $2.50 |
| Claude Haiku 5.5, high (considered) | about $0.0024, 16.9 s | about $0.25 |

Measured 2026-12-02 from one call each on a realistic input (about 6k input tokens, 260 titles). The cost is reported token usage times list price. A failed validation adds at most one retry. The key lives in its own Anthropic workspace with a spend limit.

## Known limitations and what I would do next

- **Calibration covers one student.** The heuristics were hand-checked against the builder's calendar only. Next: hand-count a month for 2–3 other students, including one with club or shared calendars, and record the numbers in [`docs/calibration.md`](docs/calibration.md).
- **The heuristics are Haas-specific.** The class, meeting, Partiful and career-genre rules assume English titles, Haas room codes and Berkeley domains. Next: per-school word lists and a larger domain list.
- **The name backstop is narrow.** The server only blocks names that sit next to separators in titles; the browser-side scrub is the main defense. Next: a semantic check on copy (a cheap classifier, escalate-only).
- **Gmail throttling.** About 1% of reads can still fail after retries, which is under the 2% cutoff. A 3,000-email folder takes about 75 seconds. Next: tune concurrency against Gmail's per-user limits.
- **Berkeley-only.** The OAuth app is Internal to the berkeley.edu org. Opening it to other schools would need Google verification and a security assessment for the restricted Gmail scope.
- **Deferred hardening.** No content-security-policy headers yet. The rate limiter is per instance. A Google revoke callback that never fires can stall a finished scan.
- **Vulnerability reports:** contact the repository owner through GitHub.

## Credits

- **Jennifer Sun** ([jennifersun022](https://github.com/jennifersun022)), Chief Creative Officer: the partners-in-crime meeting vibes, the clique and wackiest-event cards ([#6](https://github.com/travisstephenfraser/mba-2026-wrapped/pull/6)), and creative suggestions across the deck.

## License

MIT. See [`LICENSE`](LICENSE).

## Contributing

Issues are welcome, especially reports of anything the app reads or sends that the onboarding text doesn't say. Pull requests must pass CI, including the privacy scan. Never include real calendar or mail data: tests use synthetic names only.
