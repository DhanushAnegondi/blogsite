#!/usr/bin/env bash
# E07 article piece check (#85): the data-modeling-atlas article shows its code in a code morph and its schema in a Figure.
# Drafts are hidden by the loader, so the server runs on a copy of content/ with the article published:
#   bash tests/e2e/e07-dma.sh prepare     # copies content/ to scratch/e07-$SLUG-content, sets status: published + humanized
#   CONTENT_DIR=scratch/e07-data-modeling-atlas-content npm run dev -- -p 3102
#   bash tests/e2e/e07-dma.sh             # the checks
# Env: BASE_URL (default http://localhost:3102), SHOTS_DIR (default results/e07/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

SLUG=data-modeling-atlas
CONTENT_OUT="scratch/e07-$SLUG-content"
if [ "${1:-}" = prepare ]; then
  rm -rf "$CONTENT_OUT" && mkdir -p "$CONTENT_OUT" && cp -r content/. "$CONTENT_OUT/" || exit 1
  sed -i -e 's/^status: draft\r\?$/status: published\nhumanized: 2026-12-07/' "$CONTENT_OUT/writing/$SLUG.mdx" || exit 1
  grep -q '^status: published' "$CONTENT_OUT/writing/$SLUG.mdx" || { echo "prepare: no 'status: draft' line to publish in writing/$SLUG.mdx"; exit 1; }
  echo "prepared $CONTENT_OUT"
  exit 0
fi

BASE_URL="${BASE_URL:-http://localhost:3102}"
SHOTS_DIR="${SHOTS_DIR:-results/e07/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e07-dma-$$)"
PAGE="/writing/$SLUG"
failed=0
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { { printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
ge() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a>=b)}'; }
until_true() { ev "for (let i = 0; i < 100; i++) { if ($1) return 'true'; await new Promise((r) => setTimeout(r, 50)); } return 'false'"; } # <= 5s
console_errors() {
  local c e
  c="$(ab console 2>/dev/null | grep -c '^\[error\]')"
  e="$(ab errors --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{process.stdout.write(String(JSON.parse(s).data.errors.length))}catch(e){process.stdout.write('0')}})")"
  echo $((c + e))
}
trap 'ab close >/dev/null 2>&1 || true' EXIT

# --- preflight: the page answers, i.e. the server runs on the prepared content ---------------------------------------------
code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL$PAGE")"
if [ "$code" != 200 ]; then echo "FAIL preflight: $BASE_URL$PAGE answers $code. Run 'prepare' and start the server on CONTENT_DIR=$CONTENT_OUT (header of this file)."; exit 1; fi
echo "PASS preflight: $PAGE answers 200"

ab open about:blank >/dev/null 2>&1
ab set viewport 1440 900 >/dev/null 2>&1
ab set media light >/dev/null 2>&1
ab console --clear >/dev/null 2>&1
ab errors --clear >/dev/null 2>&1
ab open "$BASE_URL$PAGE" >/dev/null 2>&1 || ab open "$BASE_URL$PAGE" >/dev/null 2>&1
ab wait --load load >/dev/null 2>&1

MORPH='document.querySelectorAll("[data-code-morph]")'
check "page holds at least one code morph" "found $(ev "return $MORPH.length")" eq "$(until_true "$MORPH.length >= 1 && $MORPH[0].querySelector('[role=tab], button') !== null")" true
check "no pre outside a code morph" "" eq "$(ev "return [...document.querySelectorAll('pre')].filter(p => !p.closest('[data-code-morph]')).length")" 0
check "page holds at least one figure image" "found $(ev "return document.querySelectorAll('main figure img').length")" eq "$(ev "return document.querySelectorAll('main figure img').length >= 1")" true
# lazy images load once scrolled to, so each is brought into view before the wait
ev "for (const i of document.querySelectorAll('main figure img')) i.scrollIntoView({ block: 'center' }); return 1" >/dev/null
check "every figure image has loaded" "" eq "$(until_true "document.querySelectorAll('main figure img').length >= 1 && [...document.querySelectorAll('main figure img')].every(i => i.complete && i.naturalWidth > 0)")" true
check "zero console and page errors" "$(console_errors) errors" eq "$(console_errors)" 0

ev "const m = $MORPH[0]; if (m) m.scrollIntoView({ block: 'center' }); return 1" >/dev/null
until_true "document.readyState === 'complete'" >/dev/null
ab screenshot "$SHOTS_DIR/$SLUG-piece.png" >/dev/null 2>&1
check "shot written" "" test -s "$SHOTS_DIR/$SLUG-piece.png"

[ "$failed" = 0 ]
