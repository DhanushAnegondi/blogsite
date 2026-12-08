#!/usr/bin/env bash
# E08 release gate (#93) AC-1: every public route loads without a console error. Per route, a fresh load, then three buffers
# are read: uncaught page errors (`ab errors`), console.error calls (`ab console`), and failed sub-resource requests
# (`ab network requests`, 4xx/5xx; Chrome prints each as "Failed to load resource" in a real console, agent-browser's console
# buffer does not). The route's own document is left out of that third buffer, so a curl status check (status.sh) fails a route
# whose document is not 200 (404 for /no-signal-probe), which the browser buffers cannot see.
# Needs a production server for the full list: npm run build && npx next start -p 3102
# Env: BASE_URL (default http://localhost:3101), ROUTES (space-separated override of the list from routes.ts, e.g.
# ROUTES=/suggestions against a dev server with ENABLE_SUGGESTIONS=1).
# No -e: every route prints PASS|FAIL, the exit code is 1 when any failed or the preflight did. Waits are on conditions.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/status.sh"
SESSION="$(agent-browser session id --scope worktree --prefix rel-console-$$)"
failed=0

ab() { agent-browser --session "$SESSION" "$@"; }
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
  if [ "$got" != "$want" ]; then echo "FAIL console $route document answered $got, want $want"; failed=1; continue; fi
  ab console --clear >/dev/null 2>&1; ab errors --clear >/dev/null 2>&1; ab network requests --clear >/dev/null 2>&1
  ab open "$BASE_URL$route" >/dev/null 2>&1 || ab open "$BASE_URL$route" >/dev/null 2>&1
  ab wait --fn "document.readyState==='complete'" >/dev/null 2>&1
  ab eval "new Promise((r)=>requestAnimationFrame(()=>requestAnimationFrame(()=>r(1))))" >/dev/null 2>&1
  msgs="$( { ab errors 2>/dev/null | grep '^✗'
             ab console 2>/dev/null | grep '^\[error\]'
             ab network requests --status 400-599 2>/dev/null | grep -F '://' | grep -v '(Document)' | sed 's/^/failed request: /'; } | tr -d '\r')"
  n=0; [ -z "$msgs" ] || n="$(printf '%s\n' "$msgs" | wc -l | tr -d ' ')"
  if [ "$n" = 0 ]; then echo "PASS console $route errors=0"
  else echo "FAIL console $route errors=$n"; printf '%s\n' "$msgs" | head -3 | sed 's/^/  /'; failed=1; fi
done

[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
