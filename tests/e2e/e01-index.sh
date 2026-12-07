#!/usr/bin/env bash
# E01 index flow (#20, restyled by #177 to sourcetms.md): newest-first one-line 37px rows (#184; 44px under 768px) [year | 14px glyph | title |
# date], the year once per year, no count and no series in the row, phone rows with a 16px title, Arrow Up/Down focus,
# drafts absent, no horizontal scroll.
# Needs a dev server on the index fixtures:
#   CONTENT_DIR=tests/fixtures/index-content npm run dev -- -p 3101
# Env: BASE_URL (default http://localhost:3101), SHOTS_DIR (default results/e01/shots).
# No -e: every check prints PASS/FAIL. Each eval is an IIFE so top-level consts never clash between evals.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e01/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e01-index-$$)"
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
check "AC-1 every row is 37px (#184, the reference row)" "got $got" eq "$got" "37,37,37"
got="$(ev "$ROWS.map(r=>r.dataset.indexRow).join(',')")"
check "AC-1 newest first (11-20, 11-10, 11-01)" "got $got" eq "$got" "attention-revisited,batch-loads,idempotent-loads"
got="$(ev "$ROWS.map(r=>{const g=r.querySelector('[data-index-glyph]');return g&&g.getAttribute('alt')===''&&Math.round(g.getBoundingClientRect().width)===14}).every(Boolean)")"
check "#177 every row has a decorative 14px sticker glyph (no letter tile)" "got $got" eq "$got" true
got="$(ev "[...document.querySelectorAll('main *')].some(e=>/pirata/i.test(getComputedStyle(e).fontFamily))")"
check "#177 nothing in main is set in Pirata One" "got $got" eq "$got" false
got="$(ev "$ROWS.map(r=>r.querySelector('time').textContent).join('|')+'|'+$ROWS[1].querySelectorAll('b').length+'|'+document.body.innerText.includes('4,200')")"
check "#177 every row shows its date as Mon D; no headline count anywhere" "got $got" eq "$got" "Nov 20|Nov 10|Nov 1|0|false"
got="$(ev "$ROWS.map(r=>r.querySelector('[data-index-year]')?.textContent??'').join('|')")"
check "#177 the year prints once, on the first row of the year" "got $got" eq "$got" "2026||"
got="$(ev "document.querySelectorAll('[data-series-label]').length")"
check "#177 no series label in the rows" "got $got" eq "$got" 0
got="$(ev "document.body.innerText.includes('Work in progress')")"
check "AC-6 draft absent from /" "got $got" eq "$got" false
got="$(ev "document.querySelectorAll('main button, main [role=tab], main [role=checkbox]').length")"
check "Hick: no filter chips" "got $got" eq "$got" 0
got="$(ev "(()=>{const s=getComputedStyle($ROWS[1].querySelector('[data-index-title]'));return s.fontSize+'/'+s.lineHeight+'/'+s.fontWeight})()")"
check "#177 title is 14px/21px weight 400 (the reference index)" "got $got" eq "$got" "14px/21px/400"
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
  got="$(ev "$ROWS.map(r=>Math.round(r.getBoundingClientRect().height)>=44).every(Boolean)")"
  check "AC-4 rows >= 44px at $w" "got $got" eq "$got" true
  got="$(ev "(()=>{const t=getComputedStyle($ROWS[1].querySelector('[data-index-title]'));return [t.fontSize,t.lineHeight,(()=>{const y=getComputedStyle($ROWS[0].querySelector('[data-index-year]'));return y.fontSize+'/'+y.fontWeight})(),getComputedStyle($ROWS[1].querySelector(':scope > span:first-child')).display,getComputedStyle($ROWS[1].querySelector('time')).fontSize].join('|')})()")"
  check "issue 177 phone: title 16px/24px, the year is a 16px/600 heading line above its first row (as the reference), empty year cells hidden, date 14px at $w" "got $got" eq "$got" "16px|24px|16px/600|none|14px"
  got="$(ev "$ROWS.map(r=>{const t=r.querySelector('[data-index-title]'),lh=parseFloat(getComputedStyle(t).lineHeight);return Math.round(t.getBoundingClientRect().height/lh)<=2}).every(Boolean)")"
  check "AC-4 title at most 2 lines at $w" "got $got" eq "$got" true
  got="$(ev "document.documentElement.scrollWidth<=window.innerWidth")"
  check "AC-4 no horizontal scroll at $w (scrollWidth <= innerWidth)" "got $got" eq "$got" true
  got="$(ev "$ROWS.every(r=>r.getBoundingClientRect().width>=44)")"
  check "AC-4 rows are full-width 44px+ targets at $w" "got $got" eq "$got" true
  ab screenshot "$SHOTS_DIR/index-$w.png" >/dev/null 2>&1
done

[ "$failed" = 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit "$failed"
