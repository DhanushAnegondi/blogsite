#!/usr/bin/env bash
# E08 release gate (#97): computed-style scans on every public route at 1440 wide, page-side code in styles.js.
#   colour   chrome colours (outside stickers, covers, QSL cards, the series folder, dither art) are achromatic or exactly #ffe52f / #e07a12,
#            read in light, then dark
#   curve    every declared and running transition/animation uses cubic-bezier(0.23, 1, 0.32, 1) and 150, 180 or 400ms; running ones are
#            sampled after load, after hovering the first index row and rail link, and after Ctrl+K open and Esc
#   click    every element with a click-type handler is a button, a[href], form control, summary or label (the two scrims and the menu
#            panel and the palette's role=option rows are named exceptions in styles.js); fails when a route shows no handler at all
#   font     text renders in Inter, text in code/pre/kbd/samp in JetBrains Mono, never Pirata One
#   similarity  prose link and tag styles equal across the routes that have them; SKIP when found on fewer than 2 routes
# One `PASS|FAIL|SKIP <rule> <route> n=<violations>` line per rule x route; a FAIL carries its first items.
# Needs a production server for the full list: npm run build && npx next start -p 3102
# Env: BASE_URL (default http://localhost:3101), ROUTES (space-separated override of the list from routes.ts).
# No -e: the exit code is 1 when any rule failed or the preflight did. Waits are on conditions, never fixed ms thresholds.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/status.sh"
SESSION="$(agent-browser session id --scope worktree --prefix rel-styles-$$)"
failed=0
SIGS="$(mktemp)"

ab() { agent-browser --session "$SESSION" "$@"; }
ev() { ab eval "$1" 2>/dev/null | tail -1 | sed 's/^"//; s/"$//' | tr -d '\r'; }
trap 'ab close >/dev/null 2>&1 || true; rm -f "$SIGS"' EXIT

routes="${ROUTES:-}"
if [ -z "$routes" ]; then
  routes="$(node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "$HERE/routes.ts" "$BASE_URL")" \
    || { echo "FAIL preflight: routes.ts could not build the route list from $BASE_URL"; exit 1; }
fi
[ -n "$routes" ] || { echo "FAIL preflight: the route list is empty"; exit 1; }
[ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/")" = 200 ] || { echo "FAIL preflight: $BASE_URL/ is not answering 200"; exit 1; }
SCAN="$(cat "$HERE/styles.js")"

# load <route> <mode>: fresh load in the colour scheme, scan code installed once the page is complete and two frames old.
load() {
  ab set media "$2" >/dev/null 2>&1
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --fn "document.readyState==='complete'" >/dev/null 2>&1
  ab eval "new Promise((r)=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))" >/dev/null 2>&1
  [ "$(ev "$SCAN")" = ok ]
}
# verdict <rule> <route> <scan output>: PASS when n=0 over at least one scanned element, else FAIL with the first items; an unreadable output fails too.
verdict() {
  local n="${3#n=}" scanned; n="${n%% *}"; scanned="${3#*scanned=}"; scanned="${scanned%% *}"
  if [ "$n" = 0 ] && [ "$scanned" = 0 ]; then echo "FAIL $1 $2 n=0 scanned=0: the scan looked at nothing"; failed=1
  elif [ "$n" = 0 ]; then echo "PASS $1 $2 n=0 scanned=$scanned"
  elif [[ "$n" =~ ^[0-9]+$ ]]; then echo "FAIL $1 $2 ${3:0:420}"; failed=1
  else echo "FAIL $1 $2 n=? no reading (got: ${3:0:120})"; failed=1; fi
}

ab open about:blank >/dev/null 2>&1
ab set viewport 1440 900 >/dev/null 2>&1
for route in $routes; do
  got="$(doc_status "$BASE_URL$route")"; want="$(want_status "$route")"
  if [ "$got" != "$want" ]; then echo "FAIL styles $route document answered $got, want $want"; failed=1; continue; fi

  total=0; items=""; scanned=0
  for mode in light dark; do
    load "$route" "$mode" || { total="?"; items="scan code not installed ($mode)"; break; }
    r="$(ev 'window.__rel.colours()')"; n="${r#n=}"; n="${n%% *}"
    [[ "$n" =~ ^[0-9]+$ ]] || { total="?"; items="no reading in $mode (got: ${r:0:120})"; break; }
    sc="${r#*scanned=}"; scanned=$((scanned + ${sc%% *}))
    [ "$n" = 0 ] || { total=$((total + n)); items="${items:+$items ## }$mode: ${r#n=* scanned=* }"; }
  done
  verdict colour "$route" "n=$total scanned=$scanned $items"

  load "$route" light || { echo "FAIL styles $route scan code not installed"; failed=1; continue; }
  ab hover '[data-index-row]' >/dev/null 2>&1
  ab hover '[data-rail] a' >/dev/null 2>&1
  ab press Control+k >/dev/null 2>&1
  ab wait --fn "!!document.querySelector('[data-palette-input]')" >/dev/null 2>&1
  ab press Escape >/dev/null 2>&1
  verdict curve "$route" "$(ev 'window.__rel.curves()')"

  verdict click "$route" "$(ev 'window.__rel.clicks()')"

  verdict font "$route" "$(ev 'window.__rel.fonts()')"

  s="$(ev 'window.__rel.similarity()')"
  printf 'link\t%s\t%s\ntag\t%s\t%s\n' "$route" "$(sed 's/^link=\(.*\)|tag=.*/\1/' <<<"$s")" "$route" "$(sed 's/.*|tag=//' <<<"$s")" >> "$SIGS"
done

# similarity: per element kind, the signatures of the routes where it was found must be equal.
for kind in link tag; do
  found="$(awk -F'\t' -v k="$kind" '$1==k && $3!="absent"' "$SIGS")"
  n=0; [ -z "$found" ] || n="$(wc -l <<<"$found" | tr -d ' ')"
  if [ "$n" -lt 2 ]; then echo "SKIP similarity $kind found=$n"; continue; fi
  first="$(head -1 <<<"$found" | cut -f3)"
  differ="$(awk -F'\t' -v s="$first" '$3!=s {printf "%s ", $2}' <<<"$found")"
  if [ -z "$differ" ]; then echo "PASS similarity $kind found=$n"
  else echo "FAIL similarity $kind found=$n differs from $first: $differ"; failed=1; fi
done

[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
