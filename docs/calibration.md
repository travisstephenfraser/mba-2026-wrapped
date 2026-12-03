# Calibration (blocks launch)

Known-answer anchor for the stats: Travis hand-counts one month on his own Google Calendar and
compares with the app's `?debug=1` view. Pass = coffee chats exact, class hours within 0.5 h.

| Month | Stat | Hand count (Travis) | App (`?debug=1`) | Pass? | Notes |
|---|---|---|---|---|---|
| (light month, 2026) | Coffee chats & meetings | untraced | untraced | Pass (Travis, 2026-12-02) | Numbers not recorded; second month pending |
| (light month, 2026) | Class hours | untraced | untraced | Pass (Travis, 2026-12-02) | After class-rule + dedupe fixes (3a61166, 14293dd) |
| 2026-__ (busy month) | Coffee chats & meetings | | | | pending |
| 2026-__ (busy month) | Class hours | | | | pending |

Mismatches: write a failing test reproducing the miss (Task 2/3 heuristics), fix, re-run.

## Plant check (2026-12-02)

Broke the self-exclusion in `classmateScores` so the user would win as their own top classmate.
Result: `top_classmate` absent from public stats; `dropped` = `degenerate winner me@berkeley.edu`.
Reverted; the same input then drops with `no classmate candidates`. Guard works.

## Search path vs full read (2026-12-03, Travis's account)

Since 2026-12-03 the email cards come from Gmail search plus a sample of the newest 500 sent headers, instead of reading every sent email.
`?debug=1` runs both methods and compares them (`debug.js#methodComparison`). The reference is the full read (2,932 sent emails, 1 failed
fetch). Counts only; no names. Source: `?debug=1` on localhost, pasted by Travis.

| Check | Search | Full read | Result |
|---|---|---|---|
| Sent emails (list count) | 2,932 | 2,932 | exact |
| Career persona | garage_genius 40%, runner-up roadmap_whisperer | garage_genius 31%, same runner-up | same answer; the share comes from the sample |
| Jargon, 20 phrases | 15 exact, 5 off by one | | same top phrase (sync, 67 vs 66). The search counts threads; the full read counts distinct subjects |
| Top classmate emails | 262 | 259 | same winner |
| Other 9 candidates | 2 gaps of +29 and +2 | | both explained: the full read skips emails with 20+ recipients and search can't (128 = 128 and 30 = 30 uncapped) |
| Unexplained | +1 to +3 on three candidates | | not the cap; possibly Bcc (search may match it, the full read only reads To/Cc). Unverified |

Verdict: the search path matches the full read on every card's displayed answer for this account. One account only, so the
multi-student check below still applies, and it should also include the search-vs-full table.

## Required before sharing widely (independent audit, 2026-12-02, finding 3)

The anchor above is one account (the one the heuristics were tuned on), one light month, two stats,
no recorded numbers. Before launch: hand-count one month for **2-3 other students** (at least one with
weekly club/leadership/team meetings and one first-year), record the actual numbers below, and check
busiest week, latest night, top classmate and Partiful as well as class hours and coffee chats.

| Student | Month | Stat | Hand count | App | Pass? |
|---|---|---|---|---|---|
