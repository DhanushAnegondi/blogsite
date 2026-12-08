#!/usr/bin/env bash
# CI smoke test (issue 282 AC-3): every public route answers 200, /no-signal-probe answers 404 and /favicon.ico answers 200.
# The route list is routes.ts's (app/ pages plus the published article and series slugs from /search-index.json).
# One PASS|FAIL line per route; exit 1 when any failed or the list could not be built. No browser: that stays in the release run.
# Needs a running production server. Env: BASE_URL (default http://localhost:3101).
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/status.sh"

# Bounded wait for a server that was just started in the background (60 x 1s).
for _ in $(seq 1 60); do [ "$(doc_status "$BASE_URL/")" = 200 ] && break; sleep 1; done
[ "$(doc_status "$BASE_URL/")" = 200 ] || { echo "FAIL preflight: $BASE_URL/ is not answering 200"; exit 1; }

routes="$(node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "$HERE/routes.ts" "$BASE_URL")" \
  || { echo "FAIL preflight: routes.ts could not build the route list from $BASE_URL"; exit 1; }

failed=0
for route in $routes /favicon.ico; do
  got="$(doc_status "$BASE_URL$route")"; want="$(want_status "$route")"
  if [ "$got" = "$want" ]; then echo "PASS $route $got"; else echo "FAIL $route $got (want $want)"; failed=1; fi
done

[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
