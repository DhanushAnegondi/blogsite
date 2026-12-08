#!/usr/bin/env bash
# E05 QSL card flow (#35, #36): the end variant, receipt stub and no-signal card on /lab/qsl: parts, colours, size,
# caption gap, reduced motion, 288px, the receipt fade, the folded path, no focusable parts.
# Needs a running dev server: npm run dev -- -p 3103
# Env: BASE_URL (default http://localhost:3103), SHOTS_DIR (default results/e05/shots).
# No -e: every check prints PASS/FAIL. Each eval is an IIFE so top-level consts never clash. Waits are on conditions, never ms.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3103}"
SHOTS_DIR="${SHOTS_DIR:-results/e05/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e05-qsl-$$)"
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

# UX law proximity: the caption sits 10.5px under the card; Inter 12/16.5 (the reference figcaption, sourcetms.md:194).
got="$(ev "(()=>{const s=$END.getBoundingClientRect(),c=$END.closest('figure').querySelector('figcaption'),r=c.getBoundingClientRect(),st=getComputedStyle(c);return [(r.top-s.bottom).toFixed(1),st.fontSize,st.lineHeight,st.fontFamily.toLowerCase().includes('inter')].join(',')})()")"
check "caption gap 10.5px, Inter 12px/16.5px" "got $got" eq "$got" "10.5,12px,16.5px,true"

# Prägnanz / INV-2: stock, ink, pen and cream are the only colours; same in both themes.
colours_js="(()=>{const s=$END;const q=(n,a)=>getComputedStyle(s.querySelector('[data-qsl=\"'+n+'\"]'))[a];return [q('stock','fill'),q('die-cut','fill'),q('call-sign','fill'),q('pen','stroke'),q('rule','stroke')].join('|')})()"
want="rgb(255, 122, 26)|rgb(243, 230, 196)|rgb(43, 43, 43)|rgb(0, 0, 143)|rgb(43, 43, 43)"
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
  got="$(ev "(()=>{const els=[...document.querySelectorAll('[data-lab=end] svg, [data-lab=end] svg *, [data-lab=end] figure')];const anim=els.flatMap((e)=>e.getAnimations()).length;const t=els.filter((e)=>{const s=getComputedStyle(e);return s.animationName!=='none'||parseFloat(s.transitionDuration)>0}).length;return anim+','+t})()")"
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


# ---- #36: receipt stub and no-signal card -------------------------------------------------------------------------
# The receipt draws two layouts and shows one by a container query (#172): these pick the one on screen.
vis() { echo "[...document.querySelectorAll(\"[data-lab=$1] svg\")].find((s)=>s.getClientRects().length)"; }
RCT_E="$(vis receipt-empty)"
RCT_F="$(vis receipt-filled)"
RCT_X="$(vis receipt-failed)"
NOS='document.querySelector("[data-lab=no-signal] svg")'
NOSL='document.querySelector("[data-lab=no-signal-long] svg")'
part_counts() { # part_counts <svg expr>: call-sign,label,rule,box,pen,mark,credit,sticker,text nodes
  ev "(()=>{const s=$1;const p=(n)=>s.querySelectorAll('[data-qsl=\"'+n+'\"]').length;return [p('call-sign'),p('label'),p('rule'),p('box'),p('pen'),p('mark'),p('credit'),p('sticker'),s.querySelectorAll('text').length].join(',')})()"
}
set_theme light
ab set viewport 1280 800 >/dev/null 2>&1
open_lab

# AC-3 receipt states: empty blanks in the same frame, filled, failed.
got="$(part_counts "$RCT_E")"
check "AC-3 receipt, no data: call sign, 4 labels, 3 rules, 1 box, no pen, credit, no sticker" "got $got" eq "$got" "1,4,3,1,0,0,1,0,0"
got="$(part_counts "$RCT_F")"
check "AC-3 receipt, saved: 3 pen values, the box crossed, sticker" "got $got" eq "$got" "1,4,3,1,3,1,1,1,0"
got="$(part_counts "$RCT_X")"
check "AC-3 receipt, failed: 1 pen value (NOT LOGGED), box empty" "got $got" eq "$got" "1,4,3,1,1,0,1,0,0"
for f in "SUG 1205" "Rcvd 2026-12-05 17:42" "Words 38" "Images 1" "Logged to suggestions.md"; do
  check "AC-3 saved receipt caption reads '$f'" "" grep -qF -- "$f" <<<"$(ev "$RCT_F.closest('figure').querySelector('figcaption').textContent")"
done
check "AC-3 failed receipt label and caption say NOT LOGGED" "" grep -qF -- "NOT LOGGED" <<<"$(ev "$RCT_X.getAttribute('aria-label')+'|'+$RCT_X.closest('figure').querySelector('figcaption').textContent")"
check "AC-3 empty receipt caption does not claim a save" "" bash -c '! grep -qF -- "Logged to suggestions.md" <<<"$1"' _ "$(ev "$RCT_E.closest('figure').querySelector('figcaption').textContent")"

# AC-4 no signal: stock, Ch 404, Ur Sig 0, folded path in the label, the exact path in the caption, nine empty boxes.
got="$(part_counts "$NOS")"
check "AC-4 no signal: call sign, 5 labels, 5 rules, 9 boxes, 3 pen values, credit, sticker" "got $got" eq "$got" "1,5,5,9,3,0,1,1,0"
label="$(ev "$NOS.getAttribute('aria-label')")"
for f in "No signal" "Ch 404" "Ur Sig 0" "/WRITING/ATLAS·X·1"; do
  check "AC-4 no-signal label reads '$f'" "label: $label" grep -qF -- "$f" <<<"$label"
done
cap="$(ev "$NOS.closest('figure').querySelector('figcaption').textContent")"
check "AC-4 no-signal caption prints the path unchanged" "caption: $cap" grep -qF -- "/writing/atlas?x=1" <<<"$cap"
got="$(ev "(()=>{const s=$NOSL;return s.getAttribute('aria-label').match(/Remarks: (\S+)\./)[1].length})()")"
check "AC-4 a 100 character path folds to 40 in the label" "got $got" eq "$got" 40
got="$(ev "(()=>{const f=$NOSL.closest('figure'),c=f.querySelector('figcaption');return [c.textContent.includes('/writing/data-modeling-atlas/chapter-three/the-grain-of-a-fact-table?ref=newsletter&utm=x'),c.scrollWidth<=c.clientWidth,document.documentElement.scrollWidth<=innerWidth].join(',')})()")"
check "AC-4 long path: caption holds the whole path and wraps inside its box" "got $got" eq "$got" "true,true,true"

# Prägnanz / INV-2: only stock, ink, pen, cream; pen is a second ink off the print ink; same in both themes.
vcolours_js() { echo "(()=>{const q=(s,n,a)=>getComputedStyle(s.querySelector('[data-qsl=\"'+n+'\"]'))[a];return [q($1,'stock','fill'),q($1,'die-cut','fill'),q($1,'call-sign','fill'),q($1,'pen','stroke'),q($1,'rule','stroke')].join('|')})()"; }
for theme in light dark; do
  set_theme "$theme"
  got="$(ev "$(vcolours_js "$RCT_F")")"
  check "receipt colours are pink, cream, ink, pen blue ($theme)" "got $got" eq "$got" "rgb(255, 111, 154)|rgb(243, 230, 196)|rgb(43, 43, 43)|rgb(0, 0, 143)|rgb(43, 43, 43)"
  got="$(ev "$(vcolours_js "$NOS")")"
  check "no-signal colours are lilac, cream, ink, pen blue ($theme)" "got $got" eq "$got" "rgb(195, 166, 232)|rgb(243, 230, 196)|rgb(43, 43, 43)|rgb(0, 0, 143)|rgb(43, 43, 43)"
done

# Geometry: receipt 3.08:1 and max 560; no signal 1.54:1 and max 560; caption 10.5px under each; no focusable parts (nothing to miss at 44px).
set_theme light
got="$(ev "(()=>{const s=$RCT_F,b=s.getBoundingClientRect();return [Math.round(b.width),(b.width/b.height).toFixed(2)].join(',')})()")"
check "receipt stub is 560 wide, 3.08:1 at 1280" "got $got" eq "$got" "560,3.08"
got="$(ev "(()=>{const s=$NOS,b=s.getBoundingClientRect();return [Math.round(b.width),(b.width/b.height).toFixed(2)].join(',')})()")"
check "no-signal card is 560 wide, 1.54:1 at 1280" "got $got" eq "$got" "560,1.54"
got="$(ev "(()=>[...document.querySelectorAll('[data-lab=variants] figure')].map((f)=>(f.querySelector('figcaption').getBoundingClientRect().top-f.querySelector('svg').getBoundingClientRect().bottom).toFixed(1)).join(','))()")"
check "variant captions sit 10.5px under their card" "got $got" eq "$got" "10.5,10.5,10.5,10.5,10.5"
got="$(ev "document.querySelectorAll('[data-lab=variants] a, [data-lab=variants] button, [data-lab=variants] [tabindex], [data-lab=variants] input').length")"
check "variants have no focusable parts" "got $got" eq "$got" 0
# The perforation is punched through (the page shows through): the stub is a path with holes, not dashes.
got="$(ev "(()=>{const p=$RCT_F.querySelector('[data-qsl=stock]');return [p.tagName,p.getAttribute('fill-rule'),(p.getAttribute('d').match(/a2\.6/g)||[]).length].join(',')})()")"
check "receipt stock is punched: 14 holes, evenodd" "got $got" eq "$got" "path,evenodd,28"
ab screenshot '[data-lab=variants]' "$SHOTS_DIR/i36-qsl-variants-light-1280.png" >/dev/null 2>&1
check "screenshot variants light 1280" "" [ -s "$SHOTS_DIR/i36-qsl-variants-light-1280.png" ]
set_theme dark
ab screenshot '[data-lab=variants]' "$SHOTS_DIR/i36-qsl-variants-dark-1280.png" >/dev/null 2>&1
check "screenshot variants dark 1280" "" [ -s "$SHOTS_DIR/i36-qsl-variants-dark-1280.png" ]

# AC-3 / INV-4: the pen values fade in over 150ms; no preference, no motion at all on the other variants; reduced motion: none.
set_theme light
fade_js="(()=>{const a=[...$RCT_F.querySelectorAll('[data-qsl=pen],[data-qsl=mark]')].map((e)=>{const s=getComputedStyle(e);return s.animationName+' '+s.animationDuration});const other=[...document.querySelectorAll('[data-lab=receipt-empty] *,[data-lab=no-signal] *,[data-lab=no-signal-long] *,[data-lab=receipt-failed] svg')].filter((e)=>getComputedStyle(e).animationName!=='none'&&!e.matches('[data-qsl=pen]')).length;return [a.length,[...new Set(a)].join(';'),other].join('|')})()"
got="$(ev "$fade_js")"
check "receipt fade: 4 pen parts run qsl-fade 0.15s" "got $got" eq "$got" "4|qsl-fade 0.15s|0"
ab set media light reduced-motion >/dev/null 2>&1
open_lab
got="$(ev "$fade_js")"
check "reduced motion: receipt pen parts do not animate" "got $got" eq "$got" "4|none 0s|0"
got="$(ev "document.getAnimations().length")"
check "reduced motion: no running animation on the page" "got $got" eq "$got" 0
ab set media light >/dev/null 2>&1

# 375 wide: every variant fits, keeps its ratio, nothing scrolls sideways.
ab set viewport 375 812 >/dev/null 2>&1
set_theme light
got="$(ev "(()=>{const gap=document.querySelector('[data-lab=variants]').getBoundingClientRect().width;const r=(s)=>{const b=s.getBoundingClientRect();return (Math.round(b.width)-gap)+'@'+(b.width/b.height).toFixed(2)};return [r($RCT_F),r($NOS),document.documentElement.scrollWidth<=innerWidth].join(',')})()")"
check "375 wide: receipt (tall layout, 1.44:1) and no signal (1.54:1) fill their column, no horizontal scroll" "got $got" eq "$got" "0@1.44,0@1.54,true"
ab screenshot '[data-lab=variants]' "$SHOTS_DIR/i36-qsl-variants-light-375.png" >/dev/null 2>&1
check "screenshot variants light 375" "" [ -s "$SHOTS_DIR/i36-qsl-variants-light-375.png" ]
set_theme dark
ab screenshot '[data-lab=variants]' "$SHOTS_DIR/i36-qsl-variants-dark-375.png" >/dev/null 2>&1
check "screenshot variants dark 375" "" [ -s "$SHOTS_DIR/i36-qsl-variants-dark-375.png" ]


# #172: a narrow card shows the tall receipt layout: every printed label and pen value measures at least 9px on screen at
# 320x640 (a 288px card), in the saved, failed and empty states; wide cards keep the 616x200 drawing; one drawing shows.
ab set viewport 320 640 >/dev/null 2>&1
set_theme light
for st in "saved:$RCT_F:receipt-filled" "failed:$RCT_X:receipt-failed" "empty:$RCT_E:receipt-empty"; do
  name="${st%%:*}"; rest="${st#*:}"; expr="${rest%:*}"; lab="${rest##*:}"
  got="$(ev "(()=>{const s=$expr,b=s.getBoundingClientRect();const h=(q)=>{const v=[...s.querySelectorAll(q)].map((p)=>p.getBoundingClientRect().height);return v.length?Math.min(...v).toFixed(1):'0'};return [Math.round(b.width),s.getAttribute('viewBox'),h('[data-qsl=label]'),h('[data-qsl=pen]'),[...document.querySelectorAll('[data-lab=$lab] svg')].filter((x)=>x.getClientRects().length).length,document.documentElement.scrollWidth<=innerWidth].join('|')})()")"
  IFS='|' read -r w vb lh ph n noscroll <<<"$got"
  check "#172 $name receipt at 320: 288 wide, tall layout, one drawing shown, no horizontal scroll" "got $got" eq "$w|$vb|$n|$noscroll" "288|0 0 360 250|1|true"
  check "#172 $name receipt at 320: printed labels are at least 9px high on screen" "got $got" num_in "$lh" 9 40
  if [ "$name" != empty ]; then check "#172 $name receipt at 320: pen values are at least 9px high on screen" "got $got" num_in "$ph" 9 60; fi
  got="$(ev "$expr.closest('figure').querySelector('figcaption').textContent.length>20")"
  check "#172 $name receipt at 320: the caption still carries the fields" "got $got" eq "$got" true
done
ab scrollintoview '[data-lab=receipt-filled]' >/dev/null 2>&1
ab screenshot '[data-lab=receipt-filled]' "$SHOTS_DIR/i172-saved-320.png" >/dev/null 2>&1
check "screenshot saved receipt 320" "" [ -s "$SHOTS_DIR/i172-saved-320.png" ]
ab screenshot '[data-lab=receipt-failed]' "$SHOTS_DIR/i172-failed-320.png" >/dev/null 2>&1
check "screenshot failed receipt 320" "" [ -s "$SHOTS_DIR/i172-failed-320.png" ]
ab set viewport 1280 800 >/dev/null 2>&1
open_lab
got="$(ev "(()=>{const s=$RCT_F,b=s.getBoundingClientRect();return [Math.round(b.width),s.getAttribute('viewBox'),[...document.querySelectorAll('[data-lab=receipt-filled] svg')].filter((x)=>x.getClientRects().length).length,[...s.querySelectorAll('[data-qsl=label]')].map((p)=>p.getBoundingClientRect().height).every((v)=>v>=9)].join('|')})()")"
check "#172 receipt at 1280 is unchanged: 560 wide, 616x200 drawing, one drawing shown" "got $got" eq "$got" "560|0 0 616 200|1|true"

ab storage local clear >/dev/null 2>&1
exit "$failed"
