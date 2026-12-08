#!/usr/bin/env bash
# E07 article piece (#88, E07-REQ-05): the article renders its concrete piece. Checks: the page answers 200, at least one
# code morph, no bare `pre` outside a code morph, every figure image loads, zero console and page errors, and a shot of the
# first code morph at 1440x900 light. Drafts are hidden by the loader, so the server runs on a prepared copy of content/:
#   bash tests/e2e/e07-stp.sh prepare     # copies content/ to scratch/e07-$SLUG-content, sets status: published and
#                                         # adds humanized: 2026-12-07 in the copy's writing/$SLUG.mdx
#   CONTENT_DIR=scratch/e07-coinbase-streaming-platform-content npm run dev -- -p 3103
#   bash tests/e2e/e07-stp.sh             # the checks
# Env: BASE_URL (default http://localhost:3103), SHOTS_DIR (default results/e07/shots).
# The other e07 article scripts are this file with the SLUG line changed. No -e: every check prints PASS/FAIL, exit 1 when
# one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

SLUG=coinbase-streaming-platform
CONTENT_OUT="scratch/e07-$SLUG-content"
if [ "${1:-}" = prepare ]; then
  rm -rf "$CONTENT_OUT" && mkdir -p "$CONTENT_OUT" && cp -r content/. "$CONTENT_OUT/" || exit 1
  sed -i -e 's/^status: draft/status: published/' -e '/^status: published/a humanized: 2026-12-07' "$CONTENT_OUT/writing/$SLUG.mdx" || exit 1
  echo "prepared $CONTENT_OUT"
  exit 0
fi

BASE_URL="${BASE_URL:-http://localhost:3103}"
SHOTS_DIR="${SHOTS_DIR:-results/e07/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e07-stp-$$)"
ARTICLE="/writing/$SLUG"
MORPH='document.querySelectorAll("[data-code-morph]")'
failed=0
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { { printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
until_true() { ev "for (let i = 0; i < 100; i++) { if ($1) return 'true'; await new Promise((r) => setTimeout(r, 50)); } return 'false'"; } # <= 5s
eq() { [ "$1" = "$2" ]; }
ge() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a>=b)}'; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

console_errors() {
  local c e
  c="$(ab console 2>/dev/null | grep -c '^\[error\]')"
  e="$(ab errors --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{process.stdout.write(String(JSON.parse(s).data.errors.length))}catch(e){process.stdout.write('0')}})")"
  echo $((c + e))
}

# --- preflight: the page answers, i.e. the server runs on the prepared content ------------------------------------------------
code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL$ARTICLE")"
if [ "$code" != 200 ]; then echo "FAIL preflight: $BASE_URL$ARTICLE answers $code. Run 'prepare' and start the server on CONTENT_DIR=$CONTENT_OUT (header of this file)."; exit 1; fi
echo "PASS preflight: $ARTICLE answers 200"

ab open about:blank >/dev/null 2>&1
ab set viewport 1440 900 >/dev/null 2>&1
ab set media light >/dev/null 2>&1
ab console --clear >/dev/null 2>&1
ab errors --clear >/dev/null 2>&1
ab open "$BASE_URL$ARTICLE" >/dev/null 2>&1 || ab open "$BASE_URL$ARTICLE" >/dev/null 2>&1
ab wait --load load >/dev/null 2>&1

# --- the piece: code morphs render, and no raw pre escapes them ----------------------------------------------------------------
check "article renders at least one code morph" "" eq "$(until_true "$MORPH.length >= 1")" true
n="$(ev "return $MORPH.length")"
check "code morph count >= 1 (got $n)" "" ge "${n:-0}" 1
check "no pre outside a code morph" "" eq "$(ev "return [...document.querySelectorAll('pre')].filter((p) => !p.closest('[data-code-morph]')).length")" 0

# --- figures: every image in the article body loads (lazy images load once scrolled to) --------------------------------------------
imgs="$(ev "return document.querySelectorAll('main figure img').length")"
check "at least one figure image (got $imgs)" "" ge "${imgs:-0}" 1
check "every figure image loads with a width" "" eq "$(until_true "[...document.querySelectorAll('main figure img')].every((i) => { i.scrollIntoView({ block: 'center' }); return i.complete && i.naturalWidth > 0; })")" true

# --- every code step reads without sideways scrolling at 1440 and 1280 (#244, #284, #294): its widest line fits the box's text width and the open step's box has scrollWidth <= clientWidth --
step_overflow() { # prints widest-line-px / text-width-px of the producer step, or 0/0 when there is no such step
  ev "const p = [...document.querySelectorAll('code[data-step]')].find((c) => /def (emit|on_ack)\(/.test(c.textContent)); if (!p) return '0/0'; const b = p.closest('[data-code-box]'); const cs = getComputedStyle(b); const w = Math.max(...[...p.querySelectorAll('[data-line]')].map((l) => { const r = document.createRange(); r.selectNodeContents(l); return r.getBoundingClientRect().width; })); return Math.round(w) + '/' + Math.round(b.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight))"
}
boxes_fit() { # opens every tab of every code morph in turn; prints "<steps whose box fits>/<steps>" once the open step has settled
  ev "let n = 0, fit = 0; for (const m of document.querySelectorAll('[data-code-morph]')) { const box = m.querySelector('[data-code-box]'); for (const t of m.querySelectorAll('[role=tab]')) { t.click(); for (let i = 0; i < 100 && !(t.getAttribute('aria-selected') === 'true' && box.scrollWidth <= box.clientWidth); i++) await new Promise((r) => setTimeout(r, 50)); n++; if (box.scrollWidth <= box.clientWidth) fit++; } } return fit + '/' + n"
}
for w in 1440 1280; do
  ab set viewport "$w" 900 >/dev/null 2>&1
  until_true "innerWidth === $w" >/dev/null
  r="$(step_overflow)"
  check "producer step fits the code box at $w ($r px: widest line / text width)" "" test "${r%/*}" -gt 0 -a "${r%/*}" -le "${r#*/}"
  r="$(boxes_fit)"
  check "every code step leaves its box scrollWidth <= clientWidth at $w ($r steps fit / steps)" "" test "${r#*/}" -ge 3 -a "${r%/*}" -eq "${r#*/}"
done
ab set viewport 1440 900 >/dev/null 2>&1

# --- shot: the first code morph, then the error count --------------------------------------------------------------------------
ev "$MORPH[0].scrollIntoView({ block: 'center' }); return 1" >/dev/null
until_true "Math.abs($MORPH[0].getBoundingClientRect().top + $MORPH[0].getBoundingClientRect().height / 2 - innerHeight / 2) < 4" >/dev/null
ab screenshot "$SHOTS_DIR/$SLUG-piece.png" >/dev/null 2>&1
check "shot written" "" test -s "$SHOTS_DIR/$SLUG-piece.png"
check "zero console and page errors" "" eq "$(console_errors)" 0

exit $failed
