# Haas Wrapped Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A web app where a Haas student signs in with Google (read-only), their browser computes a 2026 Wrapped from Calendar + sent-mail headers, and they tap through themed story cards and download a share PNG.

**Architecture:** Static ES-module front end does all Google fetching and stat computation in the browser. A Flask function on Vercel has one job: turn a counts-only stats object into card copy via Claude, validated against those counts, with templated fallback. Names, emails and companies never leave the browser; they fill placeholders locally.

**Tech Stack:** Vanilla JS (ES modules, no build step, no npm deps), Google Identity Services, Gmail + Calendar REST APIs, Flask 3 on Vercel Python runtime, Anthropic Python SDK, pytest, `node --test` (Node 26), Google Fonts (Barlow, Barlow Condensed, Inter), `<canvas>` for the share PNG.

**Spec:** `docs/superpowers/specs/2026-12-02-haas-wrapped-design.md`

## Global Constraints

- Window: `2026-01-01T00:00` in the user's calendar time zone → run time.
- Google scopes, exactly: `openid email profile https://www.googleapis.com/auth/calendar.readonly https://www.googleapis.com/auth/gmail.readonly`. No write scopes ever.
- Gmail: `format=metadata`, `metadataHeaders=To,Cc,Date,Subject` only; query `in:sent after:2026/01/01`. Never use bodies or the `snippet` field. Subjects stay in the browser and only feed the local jargon count (revised 2026-12-02). Received mail is not fetched.
- What leaves the browser (POST body of `/api/copy`): only the `PublicStats` object defined in Task 4: counts, dates, buckets, `cohort`, and ≤ 300 calendar `titles` with email addresses stripped. No email addresses, company domains, or top-classmate identity. `/api/copy` never logs or stores the body.
- Allowed copy placeholders: `{first_name}`, `{top_classmate}`, `{company_1}`, `{company_2}`, `{company_3}`.
- Google access token: memory only (never localStorage, never sent to our server); revoke with `google.accounts.oauth2.revoke` after fetching finishes.
- Colors: `#003057` Haas Blue, `#FDB515` California Gold, `#FFFFFF`, `#F2F2F2` paper, `#808080`, `#434545` text. Text only in brand AA pairings.
- Fonts: Barlow (headlines), Barlow Condensed (display field, labels, stickers), Inter (body); fallback Arial, Helvetica.
- No Haas/Berkeley logo. Footer on every screen: `Unofficial, student-made. Not affiliated with or endorsed by UC Berkeley Haas.`
- Card order: cover, class_hours, coffee_chats, busiest_week, latest_night, b2b_streak, top_classmate, career_genre, partiful, cohort, dlp, share.
- `COHORTS = ["Axe","Blue","Gold","Oski","EWMBA",null]`. Tone: tongue-in-cheek Berkeley/Haas (Oski, cohorts, Chou Hall), never mean.
- `EMAIL_RE = /[\w.+-]+@[\w-]+(\.[\w-]+)+/` (same pattern in Python) for stripping and rejecting.
- A card whose stat is missing, zero, or failed a guard is dropped, never shown as 0.
- Launch on or before 2026-12-12. Calibration (Task 10) blocks launch.

## Review Focus

1. **User unticks Gmail on Google's granular consent screen** → app runs Calendar-only; Gmail cards drop; no error screen. (Test in Task 7.)
2. **Classes not on any calendar** → class_hours card dropped, other cards unaffected. (Test in Task 2.)
3. **All-day, multi-day, and declined events** (treks, holidays, declined invites) → excluded from every calendar stat. (Tests in Task 2.)
4. **Travel across time zones** → latest-night and busiest-week use the primary calendar's `timeZone`, not the browser's. (Test in Task 2.)
5. **Gmail 429 / quota or a 5,000-message sent folder** → backoff and progress continue; run finishes under 2 minutes for ≤3,000 sent. (Test in Task 7.)

## File Map

```
public/index.html            shell, fonts, footer
public/styles.css            theme, paper sheet, display field, stickers, page-curl
public/app.js                orchestrates: auth → fetch → stats → copy → render
public/js/auth.js            GIS token client, granted-scope check, revoke
public/js/google.js          fetchCalendarEvents, fetchSentHeaders (with backoff)
public/js/stats/calendar.js  pure calendar stats
public/js/stats/people.js    topClassmate, careerGenre, guards
public/js/stats/domains.js   domain → career bucket map, personal-domain list
public/js/stats/index.js     buildStats → {public, private, dropped}
public/js/cards.js           card model + DOM render + placeholder fill
public/js/share.js           canvas share-card PNG
public/js/debug.js           ?debug=1 calibration view
api/index.py                 Flask app: /api/health, /api/copy
api/copy_check.py            validate_copy, number extraction
api/templates.py             fallback copy
tests/js/*.test.mjs, tests/js/fixtures/*.json
tests/py/test_*.py
vercel.json, requirements.txt, .gitignore
```

---

### Task 0: Gate 0 — Google consent test (Travis, manual, ~15 min)

No code. Blocks Task 7 onward (Tasks 1–6 may proceed in parallel).

- [ ] **Step 1:** In console.cloud.google.com, open Rubrica's project → IAM & Admin → Settings. Record whether "Organization" is `berkeley.edu`.
- [ ] **Step 2:** Create project `haas-wrapped` (under berkeley.edu org if Step 1 says so, else personal account). Enable Gmail API + Google Calendar API.
- [ ] **Step 3:** OAuth consent screen: user type **Internal** if available, else External + Testing with Travis's berkeley.edu address as a test user. Add the Global Constraints scopes. Create a Web OAuth client with JS origins `http://localhost:3000` and the Vercel URL.
- [ ] **Step 4:** Using Google's OAuth Playground (gear → "use your own credentials") or Task 7's page once built, consent with the berkeley.edu account to `gmail.readonly` + `calendar.readonly`.
  Expected pass: token issued with both scopes. Fail modes to record: "Access blocked: admin" (→ Calendar-only per spec fallback), Gmail scope missing.
- [ ] **Step 5 (External only):** add a second test user, remove it, add a different one; record whether the slot count frees. Write results to `docs/gate0.md`.

### Task 1: Scaffold + walking skeleton

**Files:** Create `.gitignore`, `requirements.txt`, `vercel.json`, `api/index.py`, `public/index.html`, `tests/py/test_health.py`, `tests/js/smoke.test.mjs`

**Interfaces:**
- Produces: Flask `app` in `api/index.py`; `GET /api/health` → `{"ok": true}`.

- [ ] **Step 1:** `git init`; `.gitignore` with `.venv/ __pycache__/ .vercel .env* feed/`. `requirements.txt`: `flask>=3.1`, `anthropic` (pin to latest at build), `pytest`.
- [ ] **Step 2: Failing test** `tests/py/test_health.py::test_health` — `app.test_client().get("/api/health")` returns 200 and `{"ok": True}`.
- [ ] **Step 3:** `python3 -m venv .venv && .venv/bin/pip install -r requirements.txt && .venv/bin/pytest tests/py -q` → FAIL (import error).
- [ ] **Step 4:** Implement `api/index.py` with the route. `vercel.json`: rewrite `/api/(.*)` → `/api/index`; static from `public/`.
- [ ] **Step 5:** `.venv/bin/pytest tests/py -q` → 1 passed. `node --test tests/js` with a trivial `smoke.test.mjs` importing nothing → 1 pass.
- [ ] **Step 6:** `public/index.html`: loads fonts (Barlow 400/600/800, Barlow Condensed 700/900, Inter 400/500), `styles.css`, `app.js` as module, footer text verbatim.
- [ ] **Step 7 (walking skeleton):** `?fixture=1` loads `public/fixtures/stats.json` (a hand-written `PublicStats` + `PrivateStats`), POSTs public to `/api/copy` (stub returning hardcoded copy for present keys), renders cover + 3 cards + share with basic theme and ←/→. Run: `vercel dev` (or `flask --app api.index run` + static server) → deck visible at `localhost:3000/?fixture=1`. Later tasks replace each stub. Commit `chore: walking skeleton`.

### Task 2: Calendar stats (pure)

**Files:** Create `public/js/stats/calendar.js`, `tests/js/calendar.test.mjs`, `tests/js/fixtures/events.json`

**Interfaces:**
- Consumes: `Event = {id, iCalUID, start: string ISO, end: string ISO, allDay: bool, summary: string, location: string, recurring: bool, attendees: [{email, self: bool, resource: bool, responseStatus}], selfResponse: "accepted"|"declined"|"tentative"|"needsAction"|null}` (produced by Task 7; build fixtures in this shape).
- Produces, all `(events: Event[], tz: string) => …`, ignoring `allDay`, `selfResponse === "declined"`, and events longer than 4 h:
  - `classHours(events, tz) -> number` (hours, 1 decimal)
  - `coffeeChats(events, tz) -> {count: number, events: Event[]}`
  - `busiestWeek(events, tz) -> {hours: number, weekOf: "YYYY-MM-DD"} | null` (Mon–Sun weeks in `tz`)
  - `latestNight(events, tz) -> {endLocal: "HH:MM", date: "YYYY-MM-DD"} | null`
  - `b2bStreak(events, tz) -> number` (events in longest same-day chain with gaps ≤ 10 min, overlaps included)
  - `meetingHours(events, tz) -> number`

Rules pinned by spec: a class = `recurring && (summary matches /\b(MBA|EWMBA|UGBA)\s?\d{3}[A-Z]?\b/i || location matches /Chou|Cheit|Spieker|Haas/i)`. A coffee chat = 15–45 min and (exactly one non-self, non-resource attendee || summary matches /coffee|chat|catch ?up/i). Latest night ranks by minutes since 05:00 local (an end at 01:30 beats 23:00).

- [ ] **Step 1: Failing tests** (fixture tz `America/Los_Angeles`):
  - `classHours` = 3.0 for two 90-min recurring `MBA 205` events; 0 when fixture has no class-like events (Review Focus 2).
  - declined `MBA 205` excluded; all-day `Trek: NYC` excluded from `busiestWeek`; a 3-day event excluded (Review Focus 3).
  - `coffeeChats.count` = 2 for: 30-min 1:1 with `a@mckinsey.com` (counts), 30-min "Coffee w/ Sam" with 3 attendees (counts), 60-min 1:1 (doesn't).
  - `latestNight` returns `{endLocal: "01:30"}` over a 23:00 event; an event ending `2026-03-04T09:30:00Z` evaluated with tz `America/New_York` reports `"04:30"` not `"01:30"` (Review Focus 4).
  - `busiestWeek.weekOf` is the Monday date for a Sunday-heavy week.
  - `b2bStreak` = 3 for 9:00–9:50, 9:55–10:45, 10:45–11:30, 13:00–14:00.
- [ ] **Step 2:** `node --test tests/js/calendar.test.mjs` → FAIL (module missing).
- [ ] **Step 3:** Implement. Use `Intl.DateTimeFormat(…, {timeZone: tz})` parts for local dates/times; no date library.
- [ ] **Step 4:** Tests pass. Commit `feat: calendar stats`.

### Task 2b: Partiful stat (added 2026-12-02)

**Files:** Modify `public/js/stats/calendar.js`, `public/js/stats/index.js`, `api/copy_check.py`, `api/templates.py`, `api/index.py`, `public/js/cards.js`; tests in `tests/js/calendar.test.mjs`, `tests/js/build-stats.test.mjs`, `tests/py/test_copy_check.py`

**Interfaces:**
- `Event` gains `description: string` and `organizerSelf: bool` (Task 7 maps `description` and `organizer.self`).
- `partifulEvents(events) -> {events: number, hosted: number}` — match `/partiful\.com\/e\//i` on description or `/partiful/i` on summary/location; exclude declined; all-day and long events count.
- `PublicStats.partiful?: {events: number, hosted: number}`; card id `partiful` after `career_genre`.

- [ ] Tests: link in description counts; "(Check Partiful)" title counts; declined excluded; 5-hour all-day party counts; hosted = organizerSelf; description text never appears in `public` (privacy); `partiful` absent + dropped when 0; Python: `partiful` card flagged when stat absent, fallback passes validation.
- [ ] Implement, pass, commit `feat: partiful stat`.

### Task 3: People stats and guards

**Files:** Create `public/js/stats/people.js`, `public/js/stats/domains.js`, `tests/js/people.test.mjs`

**Interfaces:**
- Consumes: `Event` (Task 2); `SentMsg = {date: string ISO, to: string[], cc: string[]}` (Task 7); `selfEmail: string`.
- Produces:
  - `class DegenerateStatError extends Error {}`
  - `topClassmate(events, sent, selfEmail) -> {email, name: string|null, sharedMeetings: number, emails: number}` — throws `DegenerateStatError` if winner is self, matches `LIST_RE`, or no candidate.
  - `careerGenre(events, sent, coffeeEvents) -> {genre: "consulting"|"tech"|"finance"|"other", share: number, topCompanies: string[]}` — throws `DegenerateStatError` when zero external domains.
  - `domains.js`: `BUCKETS: Record<domain, genre>` (≥ 15 seeded per bucket: mckinsey.com, bain.com, bcg.com, deloitte.com…; google.com, apple.com, meta.com, amazon.com…; goldmansachs.com, jpmorgan.com, blackstone.com, sequoiacap.com…), `PERSONAL: Set` (gmail.com, yahoo.com, icloud.com, outlook.com, hotmail.com, me.com), `INTERNAL_RE = /(^|\.)berkeley\.edu$/`.

Rules: classmate candidates are `@berkeley.edu` addresses (incl. subdomains), score = shared meetings with ≤ 8 attendees + sent messages where they are in To/Cc and the message has ≤ 20 recipients. `LIST_RE = /^(no-?reply|mba|ewmba|haas|announce|info|admin|students?|class|program)[\w.-]*@|-(list|all|students|class)@/i`. External domain = not internal, not personal; sources are calendar attendees and sent recipients only. `topCompanies` = top 3 external domains among coffee-chat attendees, rendered as a display name by stripping TLD and title-casing (`mckinsey.com` → `Mckinsey`; leave refinement to builder).

- [ ] **Step 1: Failing tests:**
  - winner is the classmate with 4 small meetings + 3 emails over one with 1 meeting.
  - `mba-announce@haas.berkeley.edu` with the highest raw count is skipped; address only seen on 25-recipient messages is skipped.
  - throws `DegenerateStatError` when the only candidate is `selfEmail`.
  - genre `consulting`, share 0.6 for 3 mckinsey/bain + 2 google attendees; `gmail.com` and `berkeley.edu` ignored; throws on input with only internal/personal domains.
- [ ] **Step 2:** run → FAIL. **Step 3:** implement. **Step 4:** pass. **Step 5:** commit `feat: people stats with degeneracy guards`.

### Task 4: buildStats — public/private split

**Files:** Create `public/js/stats/index.js`, `tests/js/build-stats.test.mjs`

**Interfaces:**
- Consumes: Tasks 2–3.
- Produces: `buildStats({events, sent: SentMsg[]|null, selfEmail, firstName, tz, cohort}) -> {public: PublicStats, private: PrivateStats, dropped: {card: string, reason: string}[]}`

```
PublicStats = {
  class_hours?: number, coffee_chats?: number,
  busiest_week?: {hours: number, week_of: string},
  latest_night?: {end_local: string, date: string},
  b2b_streak?: number,
  top_classmate?: {shared_meetings: number, emails: number},
  career_genre?: {genre: string, share_pct: number},
  totals: {events: number, meeting_hours: number, sent_emails: number|null},
  cohort: "Axe"|"Blue"|"Gold"|"Oski"|"EWMBA"|null,
  titles: string[]   // ≤ 300, deduped, EMAIL_RE matches removed, non-declined events only
}
PrivateStats = {first_name: string, top_classmate: string|null, company_1?: string, company_2?: string, company_3?: string}
```
Each stat is computed in its own try/catch; a throw, null, or 0 omits the key and appends to `dropped`. `sent === null` (Gmail not granted) drops `top_classmate` with reason `"gmail_not_granted"` and computes `career_genre` from calendar only. `top_classmate` private value = name, else the email's local part before `.`/`_`, title-cased.

- [ ] **Step 1: Failing tests:**
  - `JSON.stringify(result.public)` matches no `EMAIL_RE`, contains no fixture company domains and not the top classmate's name outside `titles` (privacy test); a title `"Coffee w/ a@mckinsey.com"` arrives as `"Coffee w/ "`.
  - 400 titles in → 300 out, deduped.
  - fixture with no classes → `class_hours` absent and `dropped` has `{card: "class_hours"}`.
  - `sent: null` → `top_classmate` absent, `career_genre` present.
- [ ] **Step 2–4:** fail → implement → pass. **Step 5:** commit `feat: buildStats public/private split`.

### Task 5: Copy validation and fallback templates (Python)

**Files:** Create `api/copy_check.py`, `api/templates.py`, `tests/py/test_copy_check.py`

**Interfaces:**
- Produces:
  - `CARD_IDS = ["cover","class_hours","coffee_chats","busiest_week","latest_night","b2b_streak","top_classmate","career_genre","partiful","cohort","dlp","share"]`
  - `copy["cohort"]["match"] in ["Axe","Blue","Gold","Oski"]`
  - `Copy = dict[card_id, {"kicker": str, "headline": str, "body": str, "sticker": str}]` plus `copy["dlp"]["principle"] in DLPS` and `copy["share"]["promotion"]: str`
  - `DLPS = ["Question the Status Quo","Confidence Without Attitude","Students Always","Beyond Yourself"]`
  - `allowed_numbers(stats: dict) -> set[str]` — every number in stats rendered as int, 1-decimal, comma-grouped, and `share_pct` with `%`; plus `"2026"`; dates in `week_of`/`date` contribute their day and year.
  - `validate_copy(copy: dict, stats: dict) -> list[str]` — returns problems: numbers not in allowed set, placeholders outside the allowed five, cards present for keys absent from stats, missing required fields, principle not in `DLPS`.
  - `fallback_copy(stats: dict) -> Copy` — deterministic, passes `validate_copy`.

- [ ] **Step 1: Failing tests:**
  - `validate_copy` flags `"You logged 143 coffee chats"` when stats say 142; accepts `"1,204"` for 1204 and `"42%"` for share_pct 42.
  - flags `{advisor_name}`; accepts `{top_classmate}`.
  - flags a `class_hours` card when `class_hours` absent from stats.
  - `validate_copy(fallback_copy(s), s) == []` for a full stats fixture and for a minimal one (totals only).
- [ ] **Step 2–4:** fail → implement → pass. **Step 5:** commit `feat: copy validation + fallback`.

### Task 6: /api/copy with Claude

**Files:** Modify `api/index.py`; Create `tests/py/test_copy_endpoint.py`

**Interfaces:**
- Consumes: Task 5.
- Produces: `POST /api/copy` body `PublicStats` → `200 {"copy": Copy, "source": "claude"|"fallback"}`; `400` if any string matches `EMAIL_RE` or keys fall outside PublicStats; `429` over 10 req/min per IP (in-memory, per instance).

- [ ] **Step 1: Failing tests** (monkeypatch the Claude call function `generate_copy(stats) -> dict`):
  - valid model output → `source: "claude"`.
  - model output with a wrong number on both attempts → `source: "fallback"` and copy passes `validate_copy`.
  - model raises → `source: "fallback"`.
  - body containing `"x@y.com"` → 400; title `"Lunch @ Chou"` → accepted. 11th request in a minute from one IP → 429.
- [ ] **Step 2:** fail. **Step 3:** load the `claude-api` skill, then implement `generate_copy` with the Anthropic SDK: current Sonnet model, structured JSON output matching `Copy`, `max_tokens` 2000, key from `ANTHROPIC_API_KEY`. System prompt: witty, warm, tongue-in-cheek Berkeley/Haas insider (Oski, the Axe/Blue/Gold/Oski cohorts, Chou Hall), Granola-style themed cards drawn from the titles (signature move, a hill you'd die on, how far you've come), never mean, never mock a person named in a title; only use numbers present in the stats; use placeholders for names/companies; pick one DLP from the list with a one-line reason; invent a playful "unofficial promotion" title. Validate → retry once with the problems listed → fallback.
- [ ] **Step 4:** pass. **Step 5:** commit `feat: claude copy endpoint with drift check`.

### Task 7: Google auth and fetchers

**Files:** Create `public/js/auth.js`, `public/js/google.js`, `tests/js/google.test.mjs`

**Interfaces:**
- Produces:
  - `signIn(clientId) -> Promise<{token: string, granted: {calendar: bool, gmail: bool}}>` (GIS `initTokenClient`, `include_granted_scopes`; check with `google.accounts.oauth2.hasGrantedAllScopes`)
  - `revoke(token) -> Promise<void>`
  - `fetchProfile(token) -> {email, firstName}` (OpenID userinfo)
  - `fetchCalendarEvents(token, {onProgress, fetchImpl = fetch}) -> {events: Event[], tz: string}` — `calendarList` filtered to `selected === true` and excluding ids containing `#holiday`, `#contacts`, `#weeknum`; events with `singleEvents=true&timeMin&timeMax`, paginated; dedupe by `iCalUID`; `tz` from the primary calendar's `timeZone`; map to `Event` (Task 2 shape).
  - `fetchSentHeaders(token, {onProgress, fetchImpl = fetch}) -> SentMsg[]` — list ids (`maxResults=500`, paginate), then GET each with metadata headers, max 10 concurrent; on 429/5xx exponential backoff from 1 s, max 5 retries.

- [ ] **Step 1: Failing tests** with a fake `fetchImpl`:
  - two calendars returning the same `iCalUID` → one event; `#holiday` calendar never requested.
  - 429 twice then 200 → message included, `onProgress` called with increasing counts (Review Focus 5).
  - 1,200 ids → exactly 3 list calls and 1,200 GETs, never more than 10 in flight.
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5:** In `app.js`, if `granted.gmail === false`, skip `fetchSentHeaders` and pass `sent: null` (Review Focus 1). Manual check after Gate 0: consent with Gmail unticked → cards render without top_classmate.
- [ ] **Step 6:** commit `feat: google auth and fetchers`.

### Task 8: Cards, theme, page-curl

**Files:** Create `public/styles.css`, `public/js/cards.js`, `public/app.js`, `tests/js/cards.test.mjs`

**Interfaces:**
- Consumes: `buildStats` (Task 4), `/api/copy` (Task 6), Task 7 functions.
- Produces: `fillPlaceholders(text: string, priv: PrivateStats) -> string`; `cardModels(copy, publicStats) -> Card[]` in Global Constraints order, skipping absent stats; `render(root, cards, priv)`.

**Onboarding screen** (before sign-in) per spec "Onboarding and disclaimer": the three blocks verbatim in substance, cohort picker, required checkbox gating the Sign in button.
Theme per spec "Visual theme": paper sheet `#F2F2F2` with torn bottom edge (CSS `clip-path`/SVG mask) over a full-bleed field of the first name (or card word) in Barlow Condensed 900 at ~40vh, alternating Gold-on-Blue and Blue-on-Gold per card; top bar with progress dots and `{FIRSTNAME}'S 2026`; kicker tag, Barlow headline, Inter body, tilted Barlow Condensed sticker; ← Share → controls, arrow keys and tap halves; page-curl transition via CSS 3D transform on the outgoing sheet (≤ 700 ms, `prefers-reduced-motion` → crossfade). Cover: name repeated, tilted "WRAPPED 2026" stamp, Start button. Landscape on ≥ 900 px, vertical stack below. All values set with `textContent`.

- [ ] **Step 1: Failing tests:** `fillPlaceholders("Hi {first_name}", {first_name: "Ana"}) === "Hi Ana"`; missing value → placeholder sentence is replaced by the card's fallback line, never shows braces; `cardModels` omits `class_hours` when absent and keeps order.
- [ ] **Step 2–4:** fail → implement → pass.
- [ ] **Step 5:** `app.js` flow: Sign in → progress screen ("Reading your calendar…", "Reading March…") → `buildStats` → POST public → render → `revoke`. On `/api/copy` network failure, render each card with headline = the formatted stat and the label from `CARD_LABELS` in `cards.js` (no second copy of the Python templates; failure must not block the deck).
- [ ] **Step 6:** Manual: `vercel dev`, run with fixture mode `?fixture=1` (loads `tests/js/fixtures/*` instead of Google) and screenshot cover, one stat card, share card. Commit `feat: story cards and theme`.

### Task 9: Share card PNG

**Files:** Create `public/js/share.js`, `tests/js/share.test.mjs`

**Interfaces:**
- Produces: `shareTiles(publicStats, priv, copy, {includeNames: bool}) -> Tile[]` (pure) and `drawShare(canvas, tiles, firstName) -> void`; Share button downloads `haas-wrapped-2026.png` at 1080×1920.

Tiles: scalloped stamp shapes (canvas path), big number + tiny caps label, one promotion tile from `copy.share.promotion`, colors from the brand palette only. Names off by default (`includeNames: false` → no `top_classmate` or company tiles' names, numbers only).

- [ ] **Step 1: Failing tests:** `includeNames: false` → no tile text equals the classmate's name or any company; absent stats produce no tile; ≤ 7 tiles.
- [ ] **Step 2–4:** fail → implement → pass. **Step 5:** manual: download PNG in fixture mode, open it, confirm 1080×1920 and footer disclaimer present. Commit `feat: share png`.

### Task 10: Calibration view (blocks launch)

**Files:** Create `public/js/debug.js`, `docs/calibration.md`

**Interfaces:** `?debug=1` after sign-in renders tables (local only, never posted): class events counted with durations, coffee-chat events by month, busiest-week event list, `dropped` reasons, top-5 classmate candidates with scores.

- [ ] **Step 1:** Implement the view.
- [ ] **Step 2 (Travis):** on his own account, hand-count coffee chats and class hours for **one month** from Google Calendar; record both and the app's numbers in `docs/calibration.md`.
- [ ] **Step 3:** Pass = coffee chats exact and class hours within 0.5 h. On mismatch, fix the heuristic in Task 2/3 with a new test reproducing the miss, re-run.
- [ ] **Step 4:** Plant check: temporarily make `topClassmate` return self; confirm the card drops and `dropped` shows the reason; revert. Commit `chore: calibration view + results`.

### Task 11: Deploy and launch

- [ ] **Step 1:** `vercel link`; set `ANTHROPIC_API_KEY` and `GOOGLE_CLIENT_ID` (served to the page via `/api/health` → `{"ok": true, "client_id": …}`); set a monthly spend limit on the Anthropic key's workspace.
- [ ] **Step 2:** Add the production origin to the OAuth client. `vercel --prod`.
- [ ] **Step 3:** Smoke on prod with Travis's account: full deck, PNG download, Network tab shows the only POST is `/api/copy` with no `@` in the body, and the token revoke call fires.
- [ ] **Step 4 (External only):** publish a Google Form waitlist; add signups as test users (≤ 100).
- [ ] **Step 5:** Launch message to classmates (Travis, via `/writing-style-casual`).
