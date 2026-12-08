#!/usr/bin/env bash
# E08 release gate (#96): contrast, target size and focus ring are measured on every public route.
#   contrast  every visible text node >= 4.5:1 against its composited background, light and dark, at 1440
#   target    every a, button, input, textarea, select, summary, [role=button] hit box >= 44x44 at 375 and 1440
#             (rail nav links, index rows and series member rows >= 24 from 768 wide, lead rulings 184 and L2; concept terms by their 44px hit band, L10;
#             footer links from 768 wide by a 24px hit band, lead decision on issue 317)
#   focus     Tab through the page at 1440: every stop draws a >= 2px outline or a box-shadow ring
#   floor     one h1, one main, and header, nav[aria-label=Site], footer
# The page-side measuring is a11y.js. Each line is `PASS|FAIL <rule> <route> <theme|width> n=<violations> checked=<samples>`
# with the violations listed under it; a rule that measured nothing (checked=0) fails. The exit code is 1 when any failed.
# Needs a production server: npm run build && npx next start -p 3101
# Env: BASE_URL (default http://localhost:3101), ROUTES (space-separated override of routes.ts), OUT_DIR (screenshots of
# focus failures, default results/e08/shots).
# No -e: every rule x route prints PASS|FAIL. Waits are on conditions; every loop has a limit.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
OUT_DIR="${OUT_DIR:-results/e08/shots}"
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/status.sh"
SESSION="$(agent-browser session id --scope worktree --prefix rel-a11y-$$)"
failed=0

ab() { agent-browser --session "$SESSION" "$@"; }
ev() { ab eval "$1" 2>/dev/null | tail -1 | tr -d '"' | tr -d '\r'; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

routes="${ROUTES:-}"
if [ -z "$routes" ]; then
  routes="$(node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "$HERE/routes.ts" "$BASE_URL")" \
    || { echo "FAIL preflight: routes.ts could not build the route list from $BASE_URL"; exit 1; }
fi
[ -n "$routes" ] || { echo "FAIL preflight: the route list is empty"; exit 1; }
[ "$(doc_status "$BASE_URL/")" = 200 ] || { echo "FAIL preflight: $BASE_URL/ is not answering 200"; exit 1; }
mkdir -p "$OUT_DIR"

# load <route> <width> <theme>: open it at that size with that colour scheme, wait for the load, inject a11y.js.
load() {
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" 900 >/dev/null 2>&1
  ab set media "$3" >/dev/null 2>&1
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --fn "document.readyState==='complete'" >/dev/null 2>&1
  ab eval --stdin <"$HERE/a11y.js" >/dev/null 2>&1
  [ "$(ev "typeof window.__a11y")" = object ]
}

# report <rule> <route> <theme|width> <reading>: reading is "<checked>|<violations>|<item>;;<item>".
report() {
  local rule="$1" route="$2" ctx="$3" reading="$4" checked n items
  checked="${reading%%|*}"; n="${reading#*|}"; items="${n#*|}"; n="${n%%|*}"
  if [[ "$checked" =~ ^[0-9]+$ && "$n" =~ ^[0-9]+$ && "$checked" -ge 1 && "$n" -eq 0 ]]; then
    echo "PASS $rule $route $ctx n=0 checked=$checked"
  else
    echo "FAIL $rule $route $ctx n=${n:-?} checked=${checked:-0}"
    [ -n "$items" ] && sed 's/^/  /; s/;;/\n  /g' <<<"$items"
    [ -z "$reading" ] && echo "  no reading from the page"
    failed=1
  fi
}

for route in $routes; do
  got="$(doc_status "$BASE_URL$route")"; want="$(want_status "$route")"
  if [ "$got" != "$want" ]; then echo "FAIL status $route document answered $got, want $want"; failed=1; continue; fi

  for theme in light dark; do
    if ! load "$route" 1440 "$theme"; then echo "FAIL contrast $route $theme n=? checked=0 (page did not load or a11y.js did not inject)"; failed=1; continue; fi
    if [ "$(ev "window.__a11y.theme()")" != "$theme" ]; then
      echo "FAIL contrast $route $theme n=? checked=0 (data-theme is $(ev "window.__a11y.theme()"), the theme did not apply)"; failed=1; continue
    fi
    ab eval "window.__a11y.reveal()" >/dev/null 2>&1
    report contrast "$route" "$theme" "$(ev "window.__a11y.contrast()")"
    [ "$theme" = light ] && report floor "$route" 1440 "$(ev "window.__a11y.floor()")"
  done

  # Light first, dark last: the target and focus passes run in dark. 375 first, then the 1440 load that Tab walks.
  for w in 375 1440; do
    if ! load "$route" "$w" dark; then echo "FAIL target $route $w n=? checked=0 (page did not load or a11y.js did not inject)"; failed=1; continue; fi
    report target "$route" "$w" "$(ev "window.__a11y.targets($w)")"
  done

  # Focus: the 1440 load above already holds a settled page; reset focus and walk it by keyboard (:focus-visible matches).
  ev "window.__a11y.resetFocus()" >/dev/null
  stops=0; bad=""; i=0
  while [ "$i" -lt 60 ]; do
    i=$((i + 1))
    ab press Tab >/dev/null 2>&1
    res="$(ev "window.__a11y.focusRing()")"
    kind="${res%%|*}"; rest="${res#*|}"; ok="${rest%%|*}"; detail="${rest#*|}"
    [ "$kind" = stop ] || break
    stops=$((stops + 1))
    if [ "$ok" != ok ]; then
      bad+="  focus stop $stops $detail"$'\n'
      ab screenshot "$OUT_DIR/a11y-focus$(tr '/' '-' <<<"$route")-$stops.png" >/dev/null 2>&1
    fi
  done
  nbad="$(grep -c . <<<"$bad")"; [ -n "$bad" ] || nbad=0
  if [ "$i" -ge 60 ] && [ "$kind" = stop ]; then bad+="  Tab did not leave the page in 60 presses
"; nbad=$((nbad + 1)); fi
  if [ "$nbad" -eq 0 ] && [ "$stops" -ge 1 ]; then echo "PASS focus $route 1440 n=0 checked=$stops"
  else echo "FAIL focus $route 1440 n=$nbad checked=$stops"; printf '%s' "$bad"; failed=1; fi
done

[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
