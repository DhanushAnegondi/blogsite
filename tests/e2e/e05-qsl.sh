#!/usr/bin/env bash
# E05 QSL card flow (#35): the end variant on /lab/qsl: parts, colours, size, caption gap, reduced motion, 288px.
# Needs a running dev server: npm run dev -- -p 3103
# Env: BASE_URL (default http://localhost:3103), SHOTS_DIR (default results/e05/shots).
# No -e: every check prints PASS/FAIL. Each eval is an IIFE so top-level consts never clash. Waits are on conditions, never ms.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3103}"
SHOTS_DIR="${SHOTS_DIR:-results/e05/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e05-qsl)"
failed=0

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { ab eval "$1" 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
num_in() { awk -v v="${1:-x}" -v lo="$2" -v hi="$3" 'BEGIN{exit !(v+0>=lo && v+0<=hi && v!="x")}'; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

open_lab() { # the first navigation after a compile can abort; retry once, then wait for the card itself
  ab open "$BASE_URL/lab/qsl" >/dev/null 2>&1 || ab open "$BASE_URL/lab/qsl" >/dev/null 2>&1
  ab wait '[data-lab="end"] svg[role="img"]' >/dev/null 2>&1
}
set_theme() { ab storage local set theme "$1" >/dev/null 2>&1; open_lab; }

END='document.querySelector("[data-lab=end] svg")'
mkdir -p "$SHOTS_DIR"

ab open about:blank >/dev/null 2>&1
ab set viewport 1280 800 >/dev/null 2>&1
ab set media light >/dev/null 2>&1
open_lab || { echo "FAIL open $BASE_URL/lab/qsl: no card"; exit 1; }
ab storage local clear >/dev/null 2>&1
set_theme dark

# AC-3: the end variant on /lab/qsl.
got="$(ev "(()=>{const s=$END;const p=(n)=>s.querySelectorAll('[data-qsl=\"'+n+'\"]').length;return [p('call-sign'),p('label'),p('rule'),p('pen'),p('credit'),p('sticker'),p('stamp'),s.querySelectorAll('text').length].join(',')})()")"
check "AC-3 call sign, 5 labels, 5 rules, 5 pen values, credit, sticker, no stamp, no text node" "got $got" eq "$got" "1,5,5,5,1,1,0,0"
label="$(ev "$END.getAttribute('aria-label')")"
for f in "SDE-1" "Freq 2026.12.05" "Ch 1 OF 3" "Ur Sig 6 MIN"; do
  check "AC-3 label reads '$f'" "label: $label" grep -qF -- "$f" <<<"$label"
done
got="$(ev "(()=>{const s=$END;return [s.getAttribute('role'),s.querySelector('[data-qsl=credit]').getAttribute('transform')!==null].join(',')})()")"
check "AC-3 role=img and the credit line is placed" "got $got" eq "$got" "img,true"
cap="$(ev "$END.closest('figure').querySelector('figcaption').textContent")"
for f in "SDE-1" "Freq 2026.12.05" "Ch 1 OF 3" "Ur Sig 6 MIN"; do
  check "AC-3 caption repeats '$f'" "caption: $cap" grep -qF -- "$f" <<<"$cap"
done

# UX law proximity: the caption sits within 8px under the card; Inter 12/16.
got="$(ev "(()=>{const s=$END.getBoundingClientRect(),c=$END.closest('figure').querySelector('figcaption'),r=c.getBoundingClientRect(),st=getComputedStyle(c);return [Math.round(r.top-s.bottom),st.fontSize,st.lineHeight,st.fontFamily.toLowerCase().includes('inter')].join(',')})()")"
check "caption gap 8px, Inter 12px/16px" "got $got" eq "$got" "8,12px,16px,true"

# Prägnanz / INV-2: stock, ink, pen and cream are the only colours; same in both themes.
colours_js="(()=>{const s=$END;const q=(n,a)=>getComputedStyle(s.querySelector('[data-qsl=\"'+n+'\"]'))[a];return [q('stock','fill'),q('die-cut','fill'),q('call-sign','fill'),q('pen','stroke'),q('rule','stroke')].join('|')})()"
want="rgb(255, 122, 26)|rgb(243, 230, 196)|rgb(43, 43, 43)|rgb(29, 42, 58)|rgb(43, 43, 43)"
got="$(ev "$colours_js")"
check "colours are stock orange, cream, ink, pen (dark)" "got $got" eq "$got" "$want"
ab screenshot "$SHOTS_DIR/i35-qsl-dark-1280.png" >/dev/null 2>&1
check "screenshot dark 1280" "" [ -s "$SHOTS_DIR/i35-qsl-dark-1280.png" ]
set_theme light
got="$(ev "$colours_js")"
check "colours are the same in light" "got $got" eq "$got" "$want"
ab screenshot "$SHOTS_DIR/i35-qsl-light-1280.png" >/dev/null 2>&1
check "screenshot light 1280" "" [ -s "$SHOTS_DIR/i35-qsl-light-1280.png" ]

# Peak-end / taste: the call sign is 15 to 25 percent of the card height and the biggest lettering.
got="$(ev "(()=>{const s=$END;const h=(n)=>s.querySelector('[data-qsl=\"'+n+'\"]').getBoundingClientRect().height;return (h('call-sign')/s.getBoundingClientRect().height).toFixed(3)})()")"
check "call sign is 15-25% of the card height" "got $got" num_in "$got" 0.15 0.25
got="$(ev "(()=>{const s=$END;const b=[...s.querySelectorAll('[data-qsl=handle],[data-qsl=label],[data-qsl=pen],[data-qsl=sign-off],[data-qsl=credit]')].map((p)=>p.getBoundingClientRect().height);return Math.max(...b)<s.querySelector('[data-qsl=call-sign]').getBoundingClientRect().height})()")"
check "call sign is the biggest lettering" "got $got" eq "$got" true

# AC-4: reduced motion: nothing animates or transitions, with or without the preference.
for m in "light" "light reduced-motion"; do
  ab set media $m >/dev/null 2>&1
  open_lab
  got="$(ev "(()=>{const els=[...document.querySelectorAll('[data-lab=end] svg, [data-lab=end] svg *, [data-lab=end] figure')];const anim=document.getAnimations().length;const t=els.filter((e)=>{const s=getComputedStyle(e);return s.animationName!=='none'||parseFloat(s.transitionDuration)>0}).length;return anim+','+t})()")"
  check "AC-4 card is static ($m)" "got $got" eq "$got" "0,0"
done
ab screenshot "$SHOTS_DIR/i35-qsl-reduced-1280.png" >/dev/null 2>&1
ab set media light >/dev/null 2>&1

# AC-5: 288px card stays 1.54:1, readable and inside its box; a 320px phone has no horizontal scroll.
open_lab
got="$(ev "(()=>{const s=document.querySelector('[data-lab=end-narrow] svg'),b=s.getBoundingClientRect(),f=s.closest('section');return [Math.round(b.width),(b.width/b.height).toFixed(2),s.scrollWidth<=f.clientWidth,document.documentElement.scrollWidth<=innerWidth].join(',')})()")"
check "AC-5 288px card: width 288, ratio 1.54, no overflow" "got $got" eq "$got" "288,1.54,true,true"
ab set viewport 320 800 >/dev/null 2>&1
open_lab
got="$(ev "(()=>{const s=document.querySelector('[data-lab=end] svg'),b=s.getBoundingClientRect();return [Math.round(b.width)>=288,(b.width/b.height).toFixed(2),document.documentElement.scrollWidth<=innerWidth,[...document.querySelectorAll('figure')].every((f)=>f.getBoundingClientRect().right<=innerWidth)].join(',')})()")"
check "AC-5 320px viewport: card >= 288, ratio 1.54, no horizontal scroll" "got $got" eq "$got" "true,1.54,true,true"
ab set viewport 375 812 >/dev/null 2>&1
set_theme light
ab screenshot "$SHOTS_DIR/i35-qsl-light-375.png" >/dev/null 2>&1
check "screenshot light 375" "" [ -s "$SHOTS_DIR/i35-qsl-light-375.png" ]
set_theme dark
ab screenshot "$SHOTS_DIR/i35-qsl-dark-375.png" >/dev/null 2>&1
check "screenshot dark 375" "" [ -s "$SHOTS_DIR/i35-qsl-dark-375.png" ]

ab storage local clear >/dev/null 2>&1
exit "$failed"
