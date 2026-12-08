#!/usr/bin/env bash
# Self-test of tests/e2e/lib/targets.sh on the home page: the theme toggle (the menu button on phone, where the toggle sits
# in the closed sheet) and the search button are at least 44x44 and keep their focus ring inside their container at 375 and
# 1440 (E02 retro A7). Mutations, worktree only, each rerun fails and is then reverted: `!size-10` on the rail ThemeToggle ->
# `FAIL target ... 40x40`; `overflow-hidden` on the rail control row -> `FAIL target ... focus ring ... leaves div`.
# Needs any server on the site: npm run dev -- -p 3102. Env: BASE_URL (default http://localhost:3102).
# No -e: every check prints PASS/FAIL; exit 1 when one fails.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3102}"
SESSION="$(agent-browser session id --scope worktree --prefix targets-selftest-$$)"
failed=0

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { { printf '(async () => {\n'; printf '%s' "$*"; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

# shellcheck source=lib/targets.sh
. "$(dirname "${BASH_SOURCE[0]}")/lib/targets.sh"
assert_targets '[data-menu-button], [data-theme-toggle]' '[data-search].hover\:text-gray-12' # escaped class: the helper must keep the backslash (#233)

[ "$failed" = 0 ] || { echo "targets-selftest: FAILED"; exit 1; }
echo "targets-selftest: all passed"
