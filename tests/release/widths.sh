#!/usr/bin/env bash
# E08 release gate (#93) AC-2: no horizontal scroll on any public route at 320, 375, 768, 1024 and 1440 wide (height 900):
# the document's scrollWidth does not exceed its clientWidth. (Not equality: html has scrollbar-gutter: stable, so
# the root lays out 10px under the viewport and scrollWidth reads 10 below clientWidth on every page; overflow reads above.)
# The pointer never moves, so no /design sticker exists during a measurement.
# A route whose own document is not 200 (404 for /no-signal-probe) fails first (status.sh): the 404 page does not overflow.
# A FAIL also prints the element reaching furthest right, so the bug issue has a culprit.
# Needs a production server for the full list: npm run build && npx next start -p 3102
# Env: BASE_URL (default http://localhost:3101), ROUTES (space-separated override of the list from routes.ts).
# No -e: every route x width prints PASS|FAIL, the exit code is 1 when any failed or the preflight did.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/status.sh"
SESSION="$(agent-browser session id --scope worktree --prefix rel-widths-$$)"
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
[ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/")" = 200 ] || { echo "FAIL preflight: $BASE_URL/ is not answering 200"; exit 1; }

ab open about:blank >/dev/null 2>&1
for route in $routes; do
  got="$(doc_status "$BASE_URL$route")"; want="$(want_status "$route")"
  if [ "$got" != "$want" ]; then echo "FAIL width $route document answered $got, want $want"; failed=1; continue; fi
  for w in 320 375 768 1024 1440; do
    ab set viewport "$w" 900 >/dev/null 2>&1
    ab open "$BASE_URL$route" >/dev/null 2>&1 || ab open "$BASE_URL$route" >/dev/null 2>&1
    ab wait --fn "document.readyState==='complete'" >/dev/null 2>&1
    ab eval "new Promise((r)=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))" >/dev/null 2>&1
    got="$(ev "document.documentElement.scrollWidth + '|' + document.documentElement.clientWidth")"
    if [[ "$got" =~ ^[0-9]+\|[0-9]+$ ]] && [ "${got%|*}" -le "${got#*|}" ]; then echo "PASS width $route $w ($got)"
    else
      echo "FAIL width $route $w (scrollWidth|clientWidth = ${got:-no reading})"
      echo "  widest: $(ev "(()=>{const w=[...document.querySelectorAll('body *')].reduce((a,e)=>{const r=e.getBoundingClientRect().right;return r>a.r?{r,e}:a},{r:0,e:null});return w.e?w.e.tagName.toLowerCase()+(w.e.id?'#'+w.e.id:'')+(typeof w.e.className==='string'&&w.e.className?'.'+w.e.className.trim().split(/\s+/).slice(0,3).join('.'):'')+' right='+Math.round(w.r):'none'})()")"
      failed=1
    fi
  done
done

[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
