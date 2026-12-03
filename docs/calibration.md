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

## Required before sharing widely (independent audit, 2026-12-02, finding 3)

The anchor above is one account (the one the heuristics were tuned on), one light month, two stats,
no recorded numbers. Before launch: hand-count one month for **2-3 other students** (at least one with
weekly club/leadership/team meetings and one first-year), record the actual numbers below, and check
busiest week, latest night, top classmate and Partiful as well as class hours and coffee chats.

| Student | Month | Stat | Hand count | App | Pass? |
|---|---|---|---|---|---|
