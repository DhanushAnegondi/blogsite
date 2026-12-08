#!/usr/bin/env bash
# E08 UJ-3 (#95) AC-3: a published piece reaches every surface. With the publish set (tests/fixtures/uj3/publish/) laid
# over the baseline fixtures, the new Article is the first row on / (1440), a member of /series/uj3-series, and the
# palette finds it and opens it. The palette step runs in four modes (mouse click, keyboard Enter, touch tap at 375,
# reduced motion); the index and series surfaces are static, so they run once.
# Needs a dev server on the assembled content folder:
#   bash tests/e2e/uj-3.sh prepare
#   CONTENT_DIR=scratch/uj3-content npx next dev -p 3103
#   BASE_URL=http://localhost:3103 bash tests/e2e/uj-3.sh
# Env: BASE_URL (default http://localhost:3102), SHOTS_DIR (default results/e08/shots; on Windows an absolute one is a
# drive path, D:/..., since ab() turns off Git Bash path conversion and a /d/... path is not written).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition with a limit, never a fixed delay.
set -uo pipefail

CONTENT_OUT="scratch/uj3-content"
if [ "${1:-}" = prepare ]; then
  rm -rf "$CONTENT_OUT" && mkdir -p "$CONTENT_OUT" || exit 1
  cp -r tests/fixtures/content/. tests/fixtures/uj3/publish/. "$CONTENT_OUT/" || exit 1
  echo "prepared $CONTENT_OUT"
  exit 0
fi

BASE_URL="${BASE_URL:-http://localhost:3102}"
SHOTS_DIR="${SHOTS_DIR:-results/e08/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix uj-3-$$)"
SLUG=uj3-new-piece
HREF="/writing/$SLUG"
TITLE="Publishing one piece without touching the rest"
QUERY="publishing one piece"
failed=0
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
# Git Bash rewrites a lone "/" into a Windows path; keys and selectors go through untouched.
ab() { MSYS2_ARG_CONV_EXCL='*' agent-browser --session "$SESSION" "$@"; }
ev() { { printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

blank() { # blank <width> <height> [media...]: about:blank at a size, before the page loads
  local w="$1" h="$2"
  shift 2
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$w" "$h" >/dev/null 2>&1
  ab set media light "$@" >/dev/null 2>&1
}
visit() { # visit <path>: open and wait for hydration (the theme toggle is a client control)
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait --fn "document.querySelector('[data-theme-toggle]')!==null" >/dev/null 2>&1
}
fresh() { blank "$2" "$3" "${@:4}"; visit "$1"; }
# Waits poll inside the page with a 20s limit (an eval past about 25s returns nothing): a cold dev server compiles each route and the index on first hit.
until_open() { ev "for(let i=0;i<400;i++){const d=document.querySelector('[data-palette-dialog]'),p=document.querySelector('[data-palette-panel]');if(d?.open&&p&&p.getAnimations().length===0)return 'open';await new Promise(r=>setTimeout(r,50))}return 'timeout'"; }
OPT="document.querySelector('[data-results] [role=listbox] [role=option]')"
# The query, then the first option's title once it names the fixture (or the last title seen at the limit).
first_hit() {
  ab fill "[data-palette-input]" "$QUERY" >/dev/null 2>&1
  ev "let t='none';for(let i=0;i<400;i++){t=$OPT?.querySelector('[data-result-title]')?.textContent??'none';if(t===\`$TITLE\`)break;await new Promise(r=>setTimeout(r,50))}return t"
}
# path|h1 once the article has landed (or what is there at the limit). Up to 3 polls: the first push to the article
# route compiles it on a cold dev server, which took longer than one 20s poll.
landed() {
  local got i
  for i in 1 2 3; do
    got="$(ev "for(let i=0;i<400;i++){if(location.pathname==='$HREF'&&document.querySelector('main h1')?.textContent===\`$TITLE\`)break;await new Promise(r=>setTimeout(r,50))}return location.pathname+'|'+(document.querySelector('main h1')?.textContent??'none')")"
    [ "$got" = "$HREF|$TITLE" ] && break
  done
  printf '%s' "$got"
}

# --- preflight: the server answers and the index carries the fixture ---------------------------------------------------------
if [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/")" != 200 ]; then echo "FAIL preflight: $BASE_URL/ is not 200. Run 'prepare' and start next dev on CONTENT_DIR=$CONTENT_OUT (header of this file)."; exit 1; fi
in_index() { grep -q "\"slug\": *\"$SLUG\"" <<<"$(curl -s "$BASE_URL/search-index.json")"; }
check "preflight /search-index.json has $SLUG" "" in_index

# --- AC-3 index: the new piece is the first row on / ---------------------------------------------------------------------------
fresh / 1440 900
ab wait --fn "!!document.querySelector('main [data-index-row]')" >/dev/null 2>&1
got="$(ev "const r=[...document.querySelectorAll('main [data-index-row]')];return r.length+'|'+(r[0]?.getAttribute('href')??'none')+'|'+(r[0]?.querySelector('[data-index-title]')?.textContent??'none')")"
check "AC-3 / 1440: the first of >= 2 index rows links to $HREF with the fixture title" "got $got" eq "$(awk -F'|' '$1>=2{print $2"|"$3}' <<<"$got")" "$HREF|$TITLE"
ab screenshot "$SHOTS_DIR/uj-3-index.png" >/dev/null 2>&1

# --- AC-3 series: /series/uj3-series lists it ---------------------------------------------------------------------------------
fresh /series/uj3-series 1440 900
ab wait --fn "!!document.querySelector('main h1')" >/dev/null 2>&1
got="$(ev "const m=[...document.querySelectorAll('[data-series-member]')];return m.length+'|'+m.map(x=>x.getAttribute('href')).join(',')")"
check "AC-3 /series/uj3-series: one [data-series-member] linking to $HREF" "got $got" eq "$got" "1|$HREF"
ab screenshot "$SHOTS_DIR/uj-3-series.png" >/dev/null 2>&1

# --- AC-3 palette: found and opened, four modes ---------------------------------------------------------------------------------
for mode in keyboard mouse touch reduced; do
  case "$mode" in
    keyboard) fresh / 1440 900; ab press Control+k >/dev/null 2>&1 ;;
    mouse) fresh / 1440 900; ab click "[data-rail] [data-search]" >/dev/null 2>&1 ;;
    touch) blank 375 812; ab set device "iPhone 14" >/dev/null 2>&1; visit /; ab tap "[data-top-bar] > div > [data-search]" >/dev/null 2>&1 ;;
    reduced) fresh / 1440 900 reduced-motion; ab press Control+k >/dev/null 2>&1 ;;
  esac
  check "AC-3 $mode: the palette opens" "" eq "$(until_open)" open
  got="$(first_hit)"
  check "AC-3 $mode: '$QUERY' puts the fixture first" "got $got" eq "$got" "$TITLE"
  [ "$mode" = keyboard ] && ab screenshot "$SHOTS_DIR/uj-3-palette.png" >/dev/null 2>&1
  case "$mode" in
    keyboard | reduced) ab press Enter >/dev/null 2>&1 ;;
    mouse) ab click "[data-results] [role=listbox] [role=option]" >/dev/null 2>&1 ;;
    touch) ab tap "[data-results] [role=listbox] [role=option]" >/dev/null 2>&1 ;;
  esac
  got="$(landed)"
  check "AC-3 $mode: the result lands on $HREF" "got $got" eq "$got" "$HREF|$TITLE"
done

[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
