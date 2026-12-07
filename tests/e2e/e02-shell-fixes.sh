#!/usr/bin/env bash
# E02 shell fixes (#184 row pitch, #185 phone sub-line, #186 /design headline, #187 error page and the 768px rail), measured
# on the running site against docs/references/sourcetms.md 5, 6 and 10.3.
# Needs a dev server on the shell fixtures:
#   CONTENT_DIR=tests/fixtures/shell-content npm run dev -- -p 3103
# Env: BASE_URL (default http://localhost:3103), SHOTS_DIR (default results/e02/shots).
# No -e: every check prints PASS/FAIL. Each eval is an IIFE so top-level consts never clash between evals.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3103}"
SHOTS_DIR="${SHOTS_DIR:-results/e02/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e02-shell-fixes-$$)"
failed=0

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { { printf '(async () => {\n'; printf '%s' "$*"; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
trap 'ab close >/dev/null 2>&1 || true' EXIT
mkdir -p "$SHOTS_DIR"

fresh() { # fresh <path> <width> <height> <selector to wait for>: a clean page at a size (the first navigation after a compile can abort)
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" "$3" >/dev/null 2>&1
  ab set media light >/dev/null 2>&1
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait "$4" >/dev/null 2>&1
}
settle() { ev "await new Promise(r=>setTimeout(r,${1:-450}));return 'ok'" >/dev/null; }

# --- #184: desktop pitch 28px (rail) and 37px (rows); the whole pitch is the hit area (WCAG 2.5.8, >= 24px) --------------------
fresh / 1280 800 "[data-index-row]"
got="$(ev "const a=[...document.querySelectorAll('[data-rail] [data-nav-link]')].map((e)=>e.getBoundingClientRect());return a.length>1?a.map((r,i)=>i?Math.round(r.top-a[i-1].top):'h'+Math.round(r.height)).join(','):'none'")"
check "#184 rail links are 28px tall and 28px apart at 1280" "got $got" eq "$got" "h28,28,28,28,28,28"
got="$(ev "const a=[...document.querySelectorAll('[data-index-row]')].map((e)=>e.getBoundingClientRect());return a.map((r,i)=>i?Math.round(r.top-a[i-1].top):'h'+Math.round(r.height)).join(',')")"
check "#184 index rows are 37px tall and 37px apart at 1280" "got $got" eq "$got" "h37,37,37"
got="$(ev "const hit=(e,y)=>{const r=e.getBoundingClientRect(),t=document.elementFromPoint(r.left+r.width/2,y);return !!t&&e.contains(t)};return [...document.querySelectorAll('[data-rail] [data-nav-link], [data-index-row]')].every((e)=>{const r=e.getBoundingClientRect();return hit(e,r.top+1)&&hit(e,r.bottom-1)})")"
check "#184 the whole pitch of every rail link and row is its hit area (WCAG 2.5.8)" "got $got" eq "$got" true
ab screenshot "$SHOTS_DIR/shell-fixes-1280.png" >/dev/null 2>&1

# --- #184 phone keeps 44px; #185 the sub-line is 16px / 25.6px -----------------------------------------------------------------
fresh / 375 812 "[data-index-row]"
got="$(ev "return [...document.querySelectorAll('[data-index-row]')].map((e)=>Math.round(e.getBoundingClientRect().height)>=44).every(Boolean)")"
check "#184 phone index rows stay >= 44px" "got $got" eq "$got" true
got="$(ev "const s=getComputedStyle(document.querySelector('main > p'));return s.fontSize+'/'+s.lineHeight+'/'+s.letterSpacing")"
check "#185 phone index sub-line is 16px / 25.6px / -0.096px" "got $got" eq "$got" "16px/25.6px/-0.096px"
ab click "[data-menu-button]" >/dev/null 2>&1
settle
got="$(ev "return [...document.querySelectorAll('[data-menu-sheet] [data-nav-link]')].map((e)=>Math.round(e.getBoundingClientRect().height)>=44).every(Boolean)")"
check "#184 phone menu links stay >= 44px" "got $got" eq "$got" true
ab screenshot "$SHOTS_DIR/shell-fixes-375.png" >/dev/null 2>&1

# --- #185 desktop sub-line unchanged ---------------------------------------------------------------------------------------------
fresh / 1280 800 "[data-index-row]"
got="$(ev "const s=getComputedStyle(document.querySelector('main > p'));return s.fontSize+'/'+s.lineHeight")"
check "#185 desktop index sub-line stays 14px / 22.4px" "got $got" eq "$got" "14px/22.4px"

# --- #186 the /design headline is true where it is read ------------------------------------------------------------------------
for w in 375 1280; do
  fresh /design "$w" 800 "main h1"
  got="$(ev "const h=document.querySelector('main h1');const t=h.textContent;const px=parseFloat(getComputedStyle(h).fontSize);return ((t.includes('between 14 and 18px')&&px>18&&!t.includes('laptop'))?'untrue':'ok')")"
  if [ "$w" = 375 ]; then check "#186 at 375 the h1 (27px) does not claim every size is 14 to 18px without saying where it holds" "got $got" eq "$got" "ok"; else check "#186 at 1280 the headline is not untrue" "got $got" eq "$got" "ok"; fi
done

# --- #187 the error page sits on the shell's column (no padding or width of its own) -----------------------------------------------
fresh /lab/error 1280 800 "[data-render-error]"
got="$(ev "const s=getComputedStyle(document.querySelector('main'));return s.paddingLeft+'|'+s.paddingTop+'|'+s.maxWidth+'|'+s.marginLeft")"
check "#187 the error main has no padding, max-width or auto margin of its own" "got $got" eq "$got" "0px|0px|none|0px"

# --- #187 the rail follows the reference from 768px; the top bar owns everything under it --------------------------------------------
for w in 767 768 900 1023; do
  fresh / "$w" 900 "[data-index-row]"
  got="$(ev "const d=(s)=>getComputedStyle(document.querySelector(s)).display;return d('[data-rail]')+'|'+d('[data-top-bar]')+'|'+(document.documentElement.scrollWidth<=innerWidth)")"
  if [ "$w" = 767 ]; then check "#187 at 767 the top bar shows, the rail does not, no horizontal scroll" "got $got" eq "$got" "none|flex|true"; else check "#187 at $w the rail shows, the top bar does not, no horizontal scroll" "got $got" eq "$got" "flex|none|true"; fi
done
fresh / 900 900 "[data-index-row]"
got="$(ev "return Math.round(document.querySelector('[data-rail]').getBoundingClientRect().width)")"
check "#187 the sidebar is 222px at 900 (the reference's width)" "got $got" eq "$got" 222

# --- #202 the rail link (and so the hover plate) is as wide as the reference's: 182 / 188 / 214px at 768 / 900 / 1280 (measured live) ---
for pair in 768:182 900:188 1280:214; do
  w="${pair%%:*}"; want="${pair##*:}"
  fresh / "$w" 800 "[data-rail] [data-nav-link]"
  got="$(ev "const a=[...document.querySelectorAll('[data-rail] [data-nav-link]')];return a.length>1?a.map((e)=>Math.round(e.getBoundingClientRect().width)).join(','):'none'")"
  check "#202 at $w every rail link is $want px wide (+-2px)" "got $got" awk -v g="$got" -v w="$want" 'BEGIN{n=split(g,a,",");ok=n>1;for(i=1;i<=n;i++){d=a[i]-w;if(d<0)d=-d;if(d>2)ok=0};exit !ok}'
done
fresh / 375 812 "[data-menu-button]"
ab click "[data-menu-button]" >/dev/null 2>&1
settle
got="$(ev "const a=[...document.querySelectorAll('[data-menu-sheet] [data-nav-link]')];const s=document.querySelector('[data-menu-sheet]').getBoundingClientRect();return a.length>1&&a.every((e)=>e.getBoundingClientRect().right<=s.right+1)?'inside':'out'")"
check "#202 the phone sheet links stay inside the sheet" "got $got" eq "$got" inside

# --- #201 the /design headline names only sizes that hold: every body and heading size is 14 to 18px, the caption is the 12px figcaption ---
fresh /design 1280 800 "main h1"
got="$(ev "const t=document.querySelector('main h1').textContent;const px=(e)=>parseFloat(getComputedStyle(e).fontSize);const els=[...document.querySelectorAll('main h1, main h2, main p:not([data-trail-caption])')];const bad=els.filter((e)=>px(e)<14||px(e)>18).length;const cap=px(document.querySelector('[data-trail-caption]'));return [t.includes('Body and heading sizes here sit between 14 and 18px'),!/every size/.test(t),els.length>=5,bad,cap].join('|')")"
check "#201 headline says body and heading sizes (not every size), they all are 14-18px, the caption stays 12px" "got $got" eq "$got" "true|true|true|0|12"

[ "$failed" -eq 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit "$failed"
