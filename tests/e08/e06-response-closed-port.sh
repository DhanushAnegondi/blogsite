#!/usr/bin/env bash
# E08 harness (#318): e06-response.sh against a closed port reports one FAIL line that names the URL, not twenty empty-'got'
# lines, and exits 1. Needs only agent-browser (no server): the port below is closed on purpose.
#   bash tests/e08/e06-response-closed-port.sh
# Env: CLOSED_PORT (default 3109, nothing listens there).
set -uo pipefail

URL="http://localhost:${CLOSED_PORT:-3109}"
out="$(BASE_URL="$URL" bash "$(dirname "$0")/../e2e/e06-response.sh" 2>&1)"
code=$?
fails="$(grep -c '^FAIL ' <<<"$out")"
named="$(grep '^FAIL ' <<<"$out" | grep -c "$URL/suggestions")"
if [ "$code" = 1 ] && [ "$fails" = 1 ] && [ "$named" = 1 ]; then echo "PASS closed port: one FAIL line naming $URL/suggestions, exit 1"
else echo "FAIL closed port: exit $code, $fails FAIL lines, $named name the URL"; printf '%s\n' "$out" | head -5; exit 1; fi
