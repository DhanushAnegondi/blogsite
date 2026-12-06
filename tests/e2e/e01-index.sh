#!/usr/bin/env bash
# E01 index flow (#20): newest-first 44px rows, headline count in Pirata One, date fallback, series label once per run,
# phone rows >= 64px with the count in the meta line, Arrow Up/Down focus, drafts absent, no horizontal scroll.
# Needs a dev server on the index fixtures:
#   CONTENT_DIR=tests/fixtures/index-content npm run dev -- -p 3101
# Env: BASE_URL (default http://localhost:3101), SHOTS_DIR (default results/e01/shots).
# No -e: every check prints PASS/FAIL. Each eval is an IIFE so top-level consts never clash between evals.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e01/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e01-index)"
failed=0

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { ab eval "$1" 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
trap 'ab close >/dev/null 2>&1 || true' EXIT
mkdir -p "$SHOTS_DIR"

ROWS="[...document.querySelectorAll('[data-index-row]')]"
open_page() { # the first navigation after a compile can abort; retry
  ab open "$BASE_URL/" >/dev/null 2>&1 || ab open "$BASE_URL/" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait "[data-index-row]" >/dev/null 2>&1
}
at_width() { ab open about:blank >/dev/null 2>&1; ab set viewport "$1" "${2:-900}" >/dev/null 2>&1; open_page; }

# Wide: AC-1, AC-2, AC-3, AC-6.
at_width 1440 900 || { echo "FAIL open $BASE_URL/: navigation failed"; exit 1; }
got="$(ev "$ROWS.length")"
check "AC-1 three rows (draft excluded)" "got $got" eq "$got" 3
got="$(ev "$ROWS.map(r=>r.getBoundingClientRect().height).join(',')")"
check "AC-1 every row is 44px" "got $got" eq "$got" "44,44,44"
got="$(ev "$ROWS.map(r=>r.dataset.indexRow).join(',')")"
check "AC-1 newest first (11-20, 11-10, 11-01)" "got $got" eq "$got" "attention-revisited,batch-loads,idempotent-loads"
got="$(ev "$ROWS.every(r=>/Pirata/i.test(getComputedStyle(r.querySelector('span[aria-hidden]')).fontFamily))")"
check "AC-1 initial tiles are Pirata One" "got $got" eq "$got" true
got="$(ev "$ROWS.map(r=>r.querySelector('span[aria-hidden]').textContent).join('')")"
check "AC-1 initials from titles" "got $got" eq "$got" ABI
got="$(ev "(()=>{const r=$ROWS[1].querySelector('b'),u=r.nextElementSibling;return [r.textContent,/Pirata/i.test(getComputedStyle(r).fontFamily),getComputedStyle(r).fontSize,u.textContent].join('|')})()")"
check "AC-2 headline row shows number in Pirata One 30px and the unit" "got $got" eq "$got" "4,200|true|30px|rows/s"
got="$(ev "(()=>{const t=$ROWS[2].querySelector('time'),s=getComputedStyle(t);return [t.textContent,/Inter/i.test(s.fontFamily)&&!/Pirata/i.test(s.fontFamily),s.fontSize,$ROWS[2].querySelectorAll('b').length].join('|')})()")"
check "AC-2 row without headline_fact shows the date in Inter 12" "got $got" eq "$got" "1 Nov 2026|true|12px|0"
got="$(ev "document.querySelectorAll('[data-series-label]').length")"
check "AC-3 series label printed twice for three rows (once per run)" "got $got" eq "$got" 2
got="$(ev "$ROWS.map(r=>r.firstElementChild.textContent.trim()).join('|')")"
check "AC-3 second pipelines row has no label" "got $got" eq "$got" "Papers|Pipelines|"
got="$(ev "[...document.querySelectorAll('[data-series-label]')].map(l=>l.title===l.textContent).every(Boolean)")"
check "#138 every series label carries its full name as title" "got $got" eq "$got" true
got="$(ev "(()=>{const l=document.querySelector('[data-series-label]');return ['System Design DE','Data Modeling Atlas','Data Engineering Pipelines'].map(n=>{l.textContent=n;return l.scrollHeight<=l.clientHeight&&l.parentElement.getBoundingClientRect().height===44}).join('|')})()")"
check "#138 #158 real series names show whole (no clipping, 2 lines) and the row stays 44px" "got $got" eq "$got" "true|true|true"
got="$(ev "document.body.innerText.includes('Work in progress')")"
check "AC-6 draft absent from /" "got $got" eq "$got" false
got="$(ev "document.querySelectorAll('main button, main [role=tab], main [role=checkbox]').length")"
check "Hick: no filter chips" "got $got" eq "$got" 0
got="$(ev "(()=>{const s=getComputedStyle($ROWS[1].querySelector('span.block'));return s.fontSize+'/'+s.fontWeight})()")"
check "title is ui 14px, weight 500 (hierarchy by weight, not size)" "got $got" eq "$got" "14px/500"
got="$(ev "document.documentElement.scrollWidth<=window.innerWidth")"
check "no horizontal scroll at 1440" "got $got" eq "$got" true
ab screenshot "$SHOTS_DIR/index-1440.png" >/dev/null 2>&1

# AC-5: Tab to row 1, Arrow Down twice, Arrow Up once; focus ring visible.
open_page
for _ in $(seq 1 20); do   # skip link, the rail's controls, then row 1
  ab press Tab >/dev/null 2>&1
  [ "$(ev "document.activeElement.hasAttribute('data-index-row')")" = true ] && break
done
got="$(ev "document.activeElement.dataset.indexRow")"
check "AC-5 Tab reaches row 1" "got $got" eq "$got" attention-revisited
got="$(ev "(()=>{const s=getComputedStyle(document.activeElement);return s.outlineStyle+'/'+s.outlineWidth})()")"
check "focus ring visible (2px outline)" "got $got" eq "$got" "solid/2px"
ab screenshot "$SHOTS_DIR/index-focus-1440.png" >/dev/null 2>&1
ab press ArrowDown >/dev/null 2>&1
ab press ArrowDown >/dev/null 2>&1
got="$(ev "document.activeElement.dataset.indexRow")"
check "AC-5 Arrow Down twice focuses row 3" "got $got" eq "$got" idempotent-loads
ab press ArrowDown >/dev/null 2>&1
got="$(ev "document.activeElement.dataset.indexRow")"
check "AC-5 Arrow Down at the last row stays" "got $got" eq "$got" idempotent-loads
ab press ArrowUp >/dev/null 2>&1
got="$(ev "document.activeElement.dataset.indexRow")"
check "AC-5 Arrow Up returns to row 2" "got $got" eq "$got" batch-loads

# AC-4: 375 and 320.
for w in 375 320; do
  at_width "$w" 812
  got="$(ev "$ROWS.map(r=>Math.round(r.getBoundingClientRect().height)>=64).every(Boolean)")"
  check "AC-4 rows >= 64px at $w" "got $got" eq "$got" true
  got="$(ev "$ROWS.map(r=>r.querySelector('b')&&r.querySelector('b').offsetParent!==null).some(Boolean)")"
  check "AC-4 no Pirata One count at $w" "got $got" eq "$got" false
  got="$(ev "$ROWS.map(r=>r.querySelector('span.hidden').innerText).join('|')")"
  check "AC-4 meta line '{series} · {count} {unit}' at $w" "got $got" eq "$got" "Papers · 4,200 rows/s|Pipelines · 4,200 rows/s|Pipelines · 1 Nov 2026"
  got="$(ev "$ROWS.map(r=>{const t=r.querySelector('span.block'),lh=parseFloat(getComputedStyle(t).lineHeight);return Math.round(t.getBoundingClientRect().height/lh)<=2}).every(Boolean)")"
  check "AC-4 title at most 2 lines at $w" "got $got" eq "$got" true
  got="$(ev "document.documentElement.scrollWidth<=window.innerWidth")"
  check "AC-4 no horizontal scroll at $w (scrollWidth <= innerWidth)" "got $got" eq "$got" true
  got="$(ev "$ROWS.every(r=>r.getBoundingClientRect().width>=44)")"
  check "AC-4 rows are full-width 44px+ targets at $w" "got $got" eq "$got" true
  ab screenshot "$SHOTS_DIR/index-$w.png" >/dev/null 2>&1
done

[ "$failed" = 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit "$failed"
