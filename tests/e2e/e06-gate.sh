#!/usr/bin/env bash
# E06 suggestions gate (#74, AD-15): /suggestions and /api/suggestions answer 404 unless ENABLE_SUGGESTIONS=1 and the
# request is local. The 404 comes from the root proxy.ts (rewrite to an unmatched path -> the no-signal card).
# MODE=host  npm run build && ENABLE_SUGGESTIONS=1 npx next start -p 3101   (the page is live, so a 404 is the proxy's)
# MODE=off   npm run build && npx next start -p 3101                        (flag unset)
# MODE=on    ENABLE_SUGGESTIONS=1 npx next dev -p 3101                      (the rail reads the flag at build/dev time)
# Env: BASE_URL (default http://localhost:3101), SHOTS_DIR (default results/e06/shots), MODE (required).
# No -e: every check prints PASS/FAIL. Waits are on conditions, never fixed ms thresholds.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e06/shots}"
MODE="${MODE:?MODE=host|off|on}"
SESSION="$(agent-browser session id --scope worktree --prefix e06-gate-$$)"
failed=0

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { ab eval "$1" 2>/dev/null | tail -1 | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
no() { ! "$@"; }
waitf() { ab wait --fn "$1" >/dev/null 2>&1; }
trap 'ab close >/dev/null 2>&1 || true' EXIT
mkdir -p "$SHOTS_DIR"

status() { curl -s -o /dev/null -w '%{http_code}' "$@"; } # status <curl args...> <url>
H1_SUGGESTIONS='<h1[^>]*>Suggestions</h1>'

# The proxy's own answers: a non-local Host or a foreign Origin is a 404 even with the flag on and the page live.
proxy_blocks() {
  local got
  got="$(curl -s -w '\n%{http_code}' -H 'Host: example.com' "$BASE_URL/suggestions")"
  check "AC-2 Host example.com on /suggestions answers 404" "got ${got##*$'\n'}" eq "${got##*$'\n'}" 404
  check "AC-2 ... with the no-signal card (data-not-found-line), not the page" "" grep -q 'data-not-found-line' <<<"$got"
  check "AC-2 ... and no Suggestions h1" "" no grep -Eq "$H1_SUGGESTIONS" <<<"$got"
  got="$(status -X POST -H 'Host: example.com' "$BASE_URL/api/suggestions")"
  check "AC-2 POST /api/suggestions with Host example.com answers 404" "got $got" eq "$got" 404
  got="$(status -X POST -H 'Origin: http://evil.test' "$BASE_URL/api/suggestions")"
  check "AC-2 POST /api/suggestions with Origin evil.test answers 404" "got $got" eq "$got" 404
  got="$(status -H 'Origin: http://evil.test' "$BASE_URL/suggestions")"
  check "AC-2 /suggestions with Origin evil.test answers 404" "got $got" eq "$got" 404
}

open_page() { # open_page <path> <wait condition>
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  waitf "$2"
}
H1="document.querySelector('main h1')?.textContent"

case "$MODE" in
host)
  body="$(curl -s -w '\n%{http_code}' "$BASE_URL/suggestions")"
  check "host: the default (local) Host gets the live page, 200" "got ${body##*$'\n'}" eq "${body##*$'\n'}" 200
  check "host: ... with the Suggestions h1" "" grep -Eq "$H1_SUGGESTIONS" <<<"$body"
  proxy_blocks
  ;;
off)
  got="$(status "$BASE_URL/suggestions")"
  check "AC-3 GET /suggestions answers 404" "got $got" eq "$got" 404
  got="$(status -X POST "$BASE_URL/api/suggestions")"
  check "AC-3 POST /api/suggestions answers 404" "got $got" eq "$got" 404
  got="$(status "$BASE_URL/suggestions?_rsc=1")"
  check "AC-3 an RSC fetch of /suggestions answers 404" "got $got" eq "$got" 404
  ab open about:blank >/dev/null 2>&1
  ab set viewport 1440 900 >/dev/null 2>&1
  NOT_FOUND="document.querySelector('[data-not-found-line]')?.textContent.startsWith('Nothing at')"
  open_page /nope "$NOT_FOUND" || { echo "FAIL /nope never showed the no-signal card"; failed=1; }
  nope="$(ev "$H1")"
  open_page /suggestions "$NOT_FOUND" || { echo "FAIL /suggestions never showed the no-signal card"; failed=1; }
  check "AC-3 /suggestions shows the no-signal card" "" eq "$(ev "!!document.querySelector('main figure svg')&&!!document.querySelector('[data-not-found-line]')")" true
  check "AC-3 its h1 reads 'Page not found', exactly like /nope (Jakob)" "got $(ev "$H1") vs $nope" eq "$(ev "$H1")|$nope" "Page not found|Page not found"
  got="$(ev "document.querySelectorAll('a[href=\"/suggestions\"]').length")"
  check "AC-3 no link to /suggestions anywhere on the page" "got $got" eq "$got" 0
  ab screenshot "$SHOTS_DIR/gate-off-1440.png" >/dev/null 2>&1
  ;;
on)
  got="$(status "$BASE_URL/suggestions")"
  check "AC-4 GET /suggestions answers 200 on localhost" "got $got" eq "$got" 200
  proxy_blocks
  ab open about:blank >/dev/null 2>&1
  ab set viewport 1440 900 >/dev/null 2>&1
  open_page /suggestions "document.querySelector('main h1')?.textContent==='Suggestions'"
  ab storage local set theme light >/dev/null 2>&1
  open_page /suggestions "document.querySelector('main h1')?.textContent==='Suggestions'&&document.documentElement.dataset.theme==='light'"
  check "AC-4 the h1 reads Suggestions" "" eq "$(ev "$H1")" Suggestions
  got="$(ev "(()=>{const l=[...document.querySelectorAll('[data-rail] [data-nav-link]')];return l.length+'|'+(l.at(-1)?.getAttribute('href')||'')})()")"
  check "AC-4 the rail's last link (of at least 2) is /suggestions at 1440" "got $got" bash -c '[ "${0%%|*}" -ge 2 ] && [ "${0#*|}" = /suggestions ]' "$got"
  check "AC-4 the page title is Suggestions" "" grep -q '^Suggestions' <<<"$(ev "document.title")"
  ab screenshot "$SHOTS_DIR/gate-on-1440.png" >/dev/null 2>&1
  ab storage local clear >/dev/null 2>&1
  ;;
*) echo "MODE must be host, off or on"; exit 2 ;;
esac

[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
