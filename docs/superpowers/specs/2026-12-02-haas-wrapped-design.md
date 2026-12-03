# MBA 2026 Wrapped (unofficial) — Design

Date: 2026-12-02 · Owner: Travis · Status: approved 2026-12-02 · Launch: on or before 2026-12-12

## Intent

A Spotify/Granola-Wrapped-style story deck of a Haas MBA student's 2026, built from their own
Berkeley Gmail and Google Calendar. Any Haas student (1st- or 2nd-year) can run it on their own
account, tap through ~9 cards, and download a shareable final card. Launch as soon as possible so
students can wrap the year before winter break. It is a seasonal, cohort-wide moment, not a product
with retention.

## Goals

- A student signs in with their berkeley.edu Google account and gets their Wrapped in under 2 minutes.
- Stats are true. Every number on a card traces to a computed value.
- Up to 100 students can use it (Google's limit for apps that skip verification).
- Classmates trust it enough to grant inbox access: "your data never touches our server."

## Non-goals (v1)

- Google verification / CASA security assessment. The 100-user cap is accepted.
- Granola, bCourses, Slack, LinkedIn, Trackly (candidates for v1.1).
- Cohort comparisons or leaderboards ("top 5% of coffee-chatters"). These require storing data.
- Accounts, history, or re-visiting a past Wrapped. It's a one-shot run.

## Anti-goals (failure even if it works)

- Any student data stored, logged, or shared beyond generating that student's own wrap (Travis,
  2026-12-02: "nothing shared outside of the wrap"). Email bodies are never fetched.
- Any write scope. Read-only, nothing kept.
- A card that embarrasses the student or names a classmate negatively ("people you ghosted").
- Looking like an official Haas/Berkeley product. Label it "unofficial, student-made"; no Haas logo.
- A number Claude invented.

## Constraints

- Google OAuth app in **Testing** mode: max 100 test users, added by email in the Cloud console;
  tokens expire after 7 days (irrelevant for a one-shot run). Unverified-app warning screen is expected.
- `gmail.readonly` is a restricted scope. Berkeley's Workspace admin could block consent for it even
  though Travis's berkeley.edu account works with Rubrica (Rubrica's scopes may not be restricted).
  **Gate 0 below tests this before any build.**
- GCP project may live on Travis's personal Google account; that does not change what Berkeley's admin allows.
- Window: 2026-01-01 00:00 local to the moment of the run.
- Gmail API per-user quota: 250 units/s; `messages.get` = 5 units, `messages.list` = 5 units per page of up to 500 ids.

## Approaches considered

| | Approach | Trade-off | Status |
|---|---|---|---|
| A | Browser-only hybrid: Calendar via OAuth, Gmail/Granola via Takeout export upload | No verification at any scale; Takeout friction | Rejected: friction kills a seasonal moment |
| **B** | **Hosted Google sign-in for Gmail + Calendar, capped at 100 users** | Smooth UX, fast; hard ceiling of 100 | **Chosen by Travis** |
| C | Claude artifact using each viewer's own claude.ai connectors | Zero infra; only works for viewers in Travis's Claude org with connectors | Rejected: audience doesn't share a Claude org |

## Architecture (Travis decided B; the shape below is my call)

```
Browser (static page)
  ├─ Google Identity Services token client → access token (stays in browser, memory only)
  ├─ fetch Gmail + Calendar APIs directly (CORS supported)
  ├─ compute stats locally  → stats.json (counts, top domains, first names)
  ├─ POST stats.json ───────────────► /api/copy  (Flask on Vercel)
  │                                     └─ Claude API → card copy JSON
  │                                     └─ check: every number in copy ∈ stats.json, else template fallback
  ├─ render story cards, revoke Google token
  └─ export final card as PNG (client-side)
```

**Why browser-side fetching (my call, departs from "server computes" said in chat):** the server never
receives raw email or calendar data, so the trust pitch is literal, and there's no serverless timeout
on a year of email. The server's only jobs are the Claude call and serving static files.

### Data pulled

**Calendar** (`calendar.readonly`): every calendar in `calendarList` with `selected=true`
(classes often live in a secondary or subscribed bCourses calendar), excluding holiday, birthday
and contacts calendars; dedupe across calendars by `iCalUID`. `singleEvents=true`, window above.
Fields: start, end, summary, attendees (email, responseStatus), recurringEventId, location,
organizer. *(builder-check call)*

**Gmail** (`gmail.readonly`), headers only (`format=metadata`, `To,Cc,Date,Subject`; never body or snippet):
- **Sent:** `in:sent after:2026/01/01`, all messages.
- **Received mail: not fetched.** No card needs it, it is mostly automated senders, and it was the
  most expensive fetch. *(builder-check call)*
- Concurrent `messages.get` (≤10 in flight; the batch endpoint's CORS support is unconfirmed) with backoff; show a
  progress bar ("reading March…").

### Cards (v1)

1. **Intro** — "Your 2026 at Haas."
2. **Hours in class** — from recurring weekly events matching course patterns (e.g. `MBA`, `EWMBA`,
   course codes) or Haas-located recurring series.
3. **Coffee chats** — count of 15–45 min events with exactly one other attendee or titles matching
   coffee/chat/catch up; top 3 companies by external attendee domain.
4. **Busiest week** — max total scheduled hours in a Mon–Sun week, with date.
5. **Latest night** — latest-ending event of the year.
6. **Back-to-back streak** — longest run of consecutive events with ≤10 min gaps.
7. **Top classmate** — most frequent berkeley.edu person across sent-mail recipients and shared
   meetings (first name only on screen).
8. **Career genre** — external domains from calendar attendees and sent-mail recipients only (signals
   of engagement, not inbound recruiter spam), bucketed into consulting / tech / finance (IB, PE, VC) /
   other, via a hand-built domain → bucket map; genre = largest share.
8c. **Signature phrase (jargon)** — fixed list of business-speak phrases counted in the browser over
   sent-email **subject lines** and calendar titles (recurring series once). Only `{phrase, count}`
   (top 5) leaves; subject text never does. Email bodies and Gmail snippets are never read (Travis
   vetoed body scanning, 2026-12-02). A phrase in >90% of ≥20 texts is treated as a template and
   dropped. *(added 2026-12-02)*
8b. **Partiful animal** — 2026 calendar events with a `partiful.com/e/` link in the description or
   "partiful" in the title/location (single count; "hosted" dropped 2026-12-02 because Partiful's
   "Add to calendar" makes the user organizer of their copy, reading 54 hosted vs ~2 real). Declined
   events excluded; all-day and long events count (a party is a party). Descriptions are pattern-
   checked in the browser only and never leave it; only the count does. Card and onboarding say
   it only sees Partiful events that reached Google Calendar. (Partiful has no official API; the
   unofficial one needs users to paste a session token, which is out.) *(added 2026-12-02 per Travis)*
9a. **Cohort energy** — Claude picks which cohort's vibe the year matches (may differ from the
   self-reported one, for the joke).
9. **Your Defining Leadership Principle** — Claude maps the stats profile to one of Question the
   Status Quo / Confidence Without Attitude / Students Always / Beyond Yourself, with a one-line reason.
10. **Share card** — 1080×1920 PNG summary. Classmate names off by default, toggle to include.

### Onboarding and disclaimer (before Google sign-in)

One screen, plain language, checkbox to continue:
- What we read: your Google Calendar events and the To/Cc/Date/Subject of emails you **sent** in 2026.
  Subjects only feed a local business-speak count.
  Read-only. Never email bodies or received mail.
- Where it goes: stats are computed in your browser. Calendar event titles (emails removed) and
  totals go to Claude (Anthropic's API) once to write your cards. We store nothing; your Google
  access is revoked when the wrap is done.
- Partiful: we only see Partiful events that made it onto your Google Calendar.
- Limits: unofficial student project, not endorsed by Haas; heuristics can miscount; Google shows an
  "unverified app" warning; capped at 100 students (if External).
- Optional cohort picker: Axe / Blue / Gold / Oski / EWMBA / Prefer not to say.

### Tone and culture

Tongue-in-cheek Berkeley/Haas: Oski, the four FTMBA cohorts (Axe, Blue, Gold, Oski), Chou Hall,
the DLPs. v1 skeleton ships a **cohort card** ("Your calendar says Gold. Your soul says Axe.") and
the **DLP match** card; deeper culture and nuance is a polish pass after the skeleton runs.

### Visual theme (from Granola "Crunched 2026" reference + Haas Brand Hub)

What we take from the reference (techniques, not its identity: no Granola marks, wordmark, or "Crunched"):
- Landscape deck (works on laptop; reflows to vertical on phone). Each card = a **cream paper sheet**
  over a **full-bleed field of giant condensed display type** (the student's first name, or a card
  word) in a bold color.
- **Page-curl transition** between cards; torn-paper bottom edge on the sheet.
- Top bar: dotted progress indicator (one dot per card, current one highlighted) and a
  "{FIRSTNAME}'S 2026" label in condensed caps.
- Each card: a small **kicker tag** (e.g. "A perfectly normal amount of coffee…"), a large headline, a
  2–3 line body, and one tilted **sticker** label (e.g. "YOUR SIGNATURE MOVE").
- Controls: ← · Share · → ; final card has "One last thing →" to the share card.
- **Share card = collage of scalloped stamp tiles**, each one stat (big number + tiny caps label),
  plus an "unofficial promotion" title tile (e.g. "Chief Coffee-Chat Officer").
- Cover: name repeated huge, a tilted stamp "WRAPPED 2026", and a start button.

Haas Brand Hub values (haas.berkeley.edu/brand-hub/visual-identity):
- Colors: Haas Blue `#003057`, California Gold `#FDB515` (primary); White `#FFFFFF`, Light Gray
  `#F2F2F2`, Medium Gray `#808080`, Dark Gray `#434545` (secondary). Field rotates Haas Blue
  type-on-Gold and Gold type-on-Haas-Blue; paper sheet `#F2F2F2`; text Dark Gray / Haas Blue.
  Only use the brand's WCAG AA pairings for text.
- Type: Larken is desktop-only (not web-licensed), so per the brand's own fallback rule use
  **Barlow** (Google Fonts) for headlines, **Barlow Condensed** for the giant display field and
  labels, **Inter** for body. Fallback Arial/Helvetica.
- **No Haas or Berkeley logo** (brand policy: not for personal sites). Footer: "Unofficial,
  student-made. Not affiliated with or endorsed by UC Berkeley Haas." Use of the Haas name in the
  product title is Travis's call (see Open items).

### Claude copy

- **What leaves the browser:** counts, durations, dates, bucket labels, the self-reported cohort,
  and up to 300 deduped **calendar event titles** with email addresses stripped. These pass through
  `/api/copy` to Claude in one request to write themed, Granola-style copy, and are never logged or
  stored. Email addresses, company domains and the top classmate's identity still stay in the
  browser and fill placeholders (`{top_classmate}`, `{company_1}`…). Email subjects are not used
  (candidate opt-in for v1.1). *(revised 2026-12-02 per Travis)*
- One call per run, input = stats.json only, output = JSON `{card_id: {headline, subline}}` +
  DLP choice. Model: current Sonnet; confirm id and structured-output usage via the claude-api skill at build.
- Tone: witty, warm, Haas-insider, never mean.

### Numbers render from stats, never from Claude (audit fix, 2026-12-02)

Each card shows its number in a big stat block computed in the browser from the public stats
(`statFor` in `public/js/cards.js`). Claude's copy may contain no digits, number words, `%`, `#` or
multipliers; `validate_copy` rejects them and the copy retries once, then falls back. If `/api/copy`
fails for any reason, the browser renders local copy so a finished scan is never lost.

### Checks (state boundaries)

- **Placeholders (code, every run):** copy may only contain placeholders from the allowed set;
  unknown placeholders fail like drift.
- **Copy drift (code, every run):** Claude's copy may contain no numbers at all (no digits, number
  words, `%`, `#` or multipliers); card numbers render from stats only. *(Revised: the audit showed a
  numbers-in-stats allowlist leaks swapped or spelled-out numbers.)* Fail → regenerate once → template
  fallback.
- **Degeneracy (code, raises):** top classmate must not be the user, a list address, a
  noreply/automated sender, or an address on >20-recipient messages. Career-genre input must not be
  100% berkeley.edu. Any card whose stat is 0 or undefined is dropped, not shown as "0".
- **Known-answer anchor (calibration, once):** Travis hand-counts coffee chats and class hours for one
  month on his own account; the app must match before anyone else runs it.

## Access and launch

- **Gate 0 (before building):** first check whether Rubrica's GCP project (created on Travis's
  berkeley.edu account) sits under the berkeley.edu organization. If it does, create the Haas Wrapped
  project there with consent screen **Internal** (no verification, no 100-user cap, no waitlist).
  Otherwise, External project in Testing mode. Either way, add the scopes above and attempt consent
  with his berkeley.edu account. If Berkeley blocks
  `gmail.readonly`, stop and revisit (Calendar-only v1, or approach A for Gmail).
- **Waitlist:** a Google Form Travis owns. He pastes signups into the test-user list (max 100).
  Untested: whether removing a test user after their run frees the slot. If it does, the cap
  becomes concurrent rather than lifetime; check during Gate 0.
- Hosting: Vercel (Travis's stack). `ANTHROPIC_API_KEY` as a Vercel env var. Rate-limit `/api/copy`
  per IP to protect spend.

## Build order and cut lines *(builder-check call)*

1. Gate 0 consent test. 2. Calendar fetch + calendar cards with templated copy. 3. Calibration on
Travis's account (**blocks launch**). 4. Gmail sent fetch + top classmate + career genre.
5. Share PNG. 6. Claude copy + Leadership Principle card (cut first if time runs short; templated
copy ships instead). 7. Restyle to reference.

**If Gate 0 fails for Gmail:** ship Calendar-only (`calendar.readonly` is a sensitive, not
restricted, scope); drop top classmate's email component and derive career genre from calendar only.

## Open items (Travis)

- **Gate 0 progress (2026-12-02):** Rubrica's GCP project is under the berkeley.edu org, so Haas
  Wrapped will be created there with an **Internal** consent screen (no 100-user cap, no waitlist)
  pending the actual consent test with `gmail.readonly`.
- **Polish backlog (after skeleton):** richer animations; more interesting, culture-heavy questions
  and cards (DLP match depth, cohort lore).

- **Name (resolved 2026-12-02):** product and OAuth app are "MBA 2026 Wrapped (unofficial)", web client
  `mba-2026-wrapped-web`, to keep the Haas name out of the product title. Descriptive references to Haas
  in copy stay, with the not-affiliated footer.

## Left to the builder

- Course-detection and coffee-chat heuristics beyond the rules above (tune on Travis's account).
- The domain → career-bucket map contents.
- Front-end framework choice for the static page (vanilla JS is fine), animation, PNG export library.
- Exact rate-limit numbers and backoff policy.
