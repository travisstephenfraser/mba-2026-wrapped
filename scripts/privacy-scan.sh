#!/usr/bin/env bash
# Fails if the repo (tree AND full history) contains secrets, real user-data files, real event links,
# or personal commit emails. This repo is public so anyone can audit what the app does with their data.
# Runs in CI on every push and PR; run locally with: bash scripts/privacy-scan.sh
# Fail-closed: a grep error (status > 1) fails the scan instead of reading as "no matches".
set -uo pipefail
fail=0
report() { printf '::error::%b\n' "$1"; fail=1; }

SECRETS='(AKIA[0-9A-Z]{16}|gh[pousr]_[A-Za-z0-9]{20,}|github_pat_|npm_[A-Za-z0-9]{30,}|xox[abpr]-|sk-[A-Za-z0-9_-]{20,}|sk_(live|test)_|AIza[0-9A-Za-z_-]{30,}|ya29\.[A-Za-z0-9_-]{20,}|GOCSPX-[A-Za-z0-9_-]{10,}|SG\.[A-Za-z0-9_-]{20,}|-----BEGIN [A-Z ]*PRIVATE KEY|eyJ[A-Za-z0-9_-]{20,}\.eyJ|(postgres(ql)?|mysql|mongodb(\+srv)?|rediss?|smtp|amqps?)://[^ ]*:[^ ]*@)'
PARTIFUL='partiful\.com/e/[A-Za-z0-9]{10,}'   # real invite links identify private events; tests use EXAMPLE ids
FORBIDDEN='(^|/)\.env$|(^|/)\.env\.|(^|/)feed/|(^|/)\.superpowers/|\.(ics|mbox|eml|har|mov|mp4|webm|sqlite|sqlite3|db|pem|key|p12)$|client_secret.*\.json$|credentials.*\.json$|token[^/]*\.json$'

# run a grep; status 0 = matches (returned), 1 = none, >1 = error -> fail closed.
# g() runs inside $(...), a subshell, so it can't set $fail; it records errors in a marker file instead, and prints the
# diagnostic to stderr so it is never mistaken for a match (Codex review F7).
ERRFLAG=$(mktemp) || { echo "::error::mktemp failed"; exit 1; }
trap 'rm -f "$ERRFLAG"' EXIT
g() { local out; out=$("$@"); local st=$?
  if [ $st -gt 1 ]; then printf '::error::scan error (%s) running: %s\n' "$st" "$*" >&2; echo "$st" >> "$ERRFLAG"; fi
  printf '%s' "$out"; }

files=$(git ls-files) || report "git ls-files failed"
bad=$(printf '%s\n' "$files" | g grep -E "$FORBIDDEN" | grep -v '^\.env\.example$')
[ -n "$bad" ] && report "forbidden files tracked: $(echo $bad)"

hits=$(g git grep -nIE "$SECRETS" -- ':!scripts/privacy-scan.sh')
[ -n "$hits" ] && report "secret-like strings in tree:\n$(echo "$hits" | cut -c1-120)"

hits=$(g git grep -nIE "$PARTIFUL" -- ':!scripts/privacy-scan.sh' | grep -v 'partiful\.com/e/EXAMPLE')
[ -n "$hits" ] && report "real Partiful event links in tree:\n$(echo "$hits" | cut -c1-120)"

history=$(git log --all -p --no-color -- . ':!scripts/privacy-scan.sh') || report "git log failed"
hist=$(printf '%s\n' "$history" | grep -E '^\+' | g grep -E "$SECRETS|$PARTIFUL" | grep -v 'partiful\.com/e/EXAMPLE')
[ -n "$hist" ] && report "secret or real event link in git history (rewrite history; rotate any credential):\n$(echo "$hist" | cut -c1-120 | head -5)"

emails=$(git log --all --format='%ae%n%ce' | sort -u | grep -vE '@users\.noreply\.github\.com$|^noreply@anthropic\.com$|^noreply@github\.com$')  # GitHub's own identity: PR merge refs, web-UI merges
[ -n "$emails" ] && report "non-noreply commit emails: $(echo $emails)"

commits=$(git rev-list --all --count)
[ "${commits:-0}" -ge 1 ] || report "no commits visible (shallow clone?); refusing to report clean"

[ -s "$ERRFLAG" ] && report "the scan itself errored (see scan error lines above); refusing to report clean"

[ $fail -eq 0 ] && echo "privacy scan: clean ($commits commits, $(printf '%s\n' "$files" | wc -l | tr -d ' ') files)"
exit $fail
