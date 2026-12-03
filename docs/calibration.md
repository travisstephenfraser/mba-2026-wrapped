# Calibration (blocks launch)

Known-answer anchor for the stats: Travis hand-counts one month on his own Google Calendar and
compares with the app's `?debug=1` view. Pass = coffee chats exact, class hours within 0.5 h.

| Month | Stat | Hand count (Travis) | App (`?debug=1`) | Pass? | Notes |
|---|---|---|---|---|---|
| 2026-__ | Coffee chats | | | | |
| 2026-__ | Class hours | | | | |

Mismatches: write a failing test reproducing the miss (Task 2/3 heuristics), fix, re-run.

## Plant check (2026-12-02)

Broke the self-exclusion in `classmateScores` so the user would win as their own top classmate.
Result: `top_classmate` absent from public stats; `dropped` = `degenerate winner me@berkeley.edu`.
Reverted; the same input then drops with `no classmate candidates`. Guard works.
