#!/usr/bin/env bash
# E01 scaffold flow (#13): the home page serves, renders clean, and has one h1 and lang=en.
# Needs a running dev server: npm run dev -- -p 3101
# Env: BASE_URL (default http://localhost:3101), SHOTS_DIR (default results/e01/shots).
# No -e: every check prints PASS/FAIL; a failed capture becomes a non-empty failure text.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e01/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e01-scaffold-$$)"
failed=0

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

status="$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/")" || status="curl failed ($status)"
check "GET / returns 200" "got $status" [ "$status" = 200 ]

ab set viewport 1280 800 >/dev/null
# The first navigation in a fresh browser can abort while the dev server compiles; retry once.
# A failed open leaves a stale page in the browser, so the page checks would read the wrong document.
if ! { ab open "$BASE_URL/" >/dev/null || ab open "$BASE_URL/" >/dev/null; }; then
  echo "FAIL open $BASE_URL/: navigation failed, page checks not run"
  exit 1
fi
ab wait --load load >/dev/null

errors="$(ab --json errors | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const e=JSON.parse(s).data.errors;console.log(e.map(x=>JSON.stringify(x)).join("\n"))})')" || errors="could not read errors"
check "no page errors" "$errors" [ -z "$errors" ]

console_errors="$(ab --json console | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>{const m=JSON.parse(s).data.messages.filter(x=>x.type==="error");console.log(m.map(x=>x.text).join("\n"))})')" || console_errors="could not read console"
check "no console errors" "$console_errors" [ -z "$console_errors" ]

h1="$(ab get count h1)" || h1="could not count h1"
check "exactly one h1" "got $h1" [ "$h1" = 1 ]

lang="$(ab get count 'html[lang="en"]')" || lang="could not count html[lang=en]"
check "html lang=en" "got $lang" [ "$lang" = 1 ]

mkdir -p "$SHOTS_DIR"
shot="$SHOTS_DIR/i13-home-1280.png"
rm -f "$shot"
ab screenshot "$shot" >/dev/null
check "screenshot $shot" "file missing or empty" [ -s "$shot" ]

exit "$failed"
