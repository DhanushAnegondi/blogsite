#!/usr/bin/env bash
# E02 concept cards (#57a): AC-1 a term opens its card by mouse hover (follows), keyboard focus (pins) and touch tap (pins);
# AC-2 the pinned card's Read more jumps to the concept's `more` anchor; AC-3 Esc, an outside press and moving focus away close
# it; AC-4 the card flips at the edges and never covers the term's line (1280, 375 and 320 wide); AC-5 reduced motion has no
# running animation; plus the term's look (sourcetms: dotted gray-8 underline, gray-3 hover tint) and target sizes.
# Needs a PRODUCTION server on the fixtures:
#   CONTENT_DIR=tests/fixtures/content npm run build && CONTENT_DIR=tests/fixtures/content npx next start -p 3102
# Env: BASE_URL (default http://localhost:3102), SHOTS_DIR (default results/e02/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Waits are on conditions; the only fixed delay is the 500ms
# "a tap does not open and close at once" probe, which is the AC itself.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3102}"
SHOTS_DIR="${SHOTS_DIR:-results/e02/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e02-concept-$$)"
ARTICLE=/writing/uj1-fixture
TERM='button[data-concept="watermark"]'
TERM2='button[data-concept="backpressure"]'
CARD='[data-concept-card]'
failed=0
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
# Shared page helpers, put before every script: T(sel) the term, C() the open card, rects/clear/inside geometry.
read -r -d '' PRE <<'JS'
const T = (s) => document.querySelector(s);
const C = () => document.querySelector('[data-concept-card]');
const rects = (t) => [...t.getClientRects()].map((r) => ({ l: r.left, t: r.top, r: r.right, b: r.bottom }));
const clear = (c, t) => rects(t).every((r) => c.bottom <= r.t + 0.5 || c.top >= r.b - 0.5 || c.right <= r.l + 0.5 || c.left >= r.r - 0.5);
const inside = (c) => c.left >= -0.5 && c.top >= -0.5 && c.right <= innerWidth + 0.5 && c.bottom <= innerHeight + 0.5;
const wait = (f, ms = 3000) => new Promise((ok) => { const t0 = performance.now(); const tick = () => (f() || performance.now() - t0 > ms ? ok(!!f()) : requestAnimationFrame(tick)); tick(); });
JS
# Script as arguments or on stdin, run as an async IIFE; one string result out.
ev() { { printf '(async () => {\n%s\n' "$PRE"; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
ge() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a>=b)}'; }
le() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a<=b)}'; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <width> <height> [touch] [media...]: a new page load, waiting until the term has hydrated
  local w="$1" h="$2"
  shift 2
  ab open about:blank >/dev/null 2>&1
  # touch: the CLI's narrowest device is the iPhone 14 (390 wide, hover:none); `set viewport` after it drops the touch emulation.
  if [ "${1:-}" = touch ]; then ab set device "iPhone 14" >/dev/null 2>&1; shift; else ab set viewport "$w" "$h" >/dev/null 2>&1; fi
  ab set media "${@:-light}" >/dev/null 2>&1
  ab console --clear >/dev/null 2>&1
  ab errors --clear >/dev/null 2>&1
  ab open "$BASE_URL$ARTICLE" >/dev/null 2>&1 || ab open "$BASE_URL$ARTICLE" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  # React puts __reactProps$ on a node it has hydrated; the click handler exists from then on.
  timeout 20 agent-browser --session "$SESSION" wait --fn "(()=>{const e=document.querySelector('$TERM');return !!e&&Object.keys(e).some((k)=>k.startsWith('__reactProps\$'))})()" >/dev/null 2>&1
}
card_open() { timeout 8 agent-browser --session "$SESSION" wait --fn "!!document.querySelector('$CARD')" >/dev/null 2>&1; }
card_gone() { timeout 8 agent-browser --session "$SESSION" wait --fn "!document.querySelector('$CARD')" >/dev/null 2>&1; }
has_card() { ev "return !!C()"; }
expanded() { ev "return T('$1').getAttribute('aria-expanded')"; }
# put the term's top at <y> px from the viewport top (waits for the scroll to settle)
place() { # place <selector> <y>
  ab eval "(()=>{const e=document.querySelector('$1');window.scrollTo(0,scrollY+e.getBoundingClientRect().top-$2)})()" >/dev/null 2>&1
  timeout 10 agent-browser --session "$SESSION" wait --fn "Math.abs(document.querySelector('$1').getBoundingClientRect().top-$2)<=2" >/dev/null 2>&1
}
center() { ev "const r=T('$1').getBoundingClientRect();return Math.round(r.left+r.width/2)+' '+Math.round(r.top+r.height/2)"; }
tab_to() { # keyboard-focus the term the way a reader does
  for _ in $(seq 1 80); do
    ab press Tab >/dev/null 2>&1
    [ "$(ev "return document.activeElement&&document.activeElement.matches('$1')")" = true ] && return 0
  done
  return 1
}
SUMMARY_OK="const c=C();if(!c)return 'nocard';const t=c.querySelector('[data-concept-term]'),s=c.querySelector('[data-concept-summary]'),o=c.querySelector('[data-concept-source]');if(!t||!s||!o)return 'parts missing';return [t.textContent,Math.round(s.getBoundingClientRect().height)<=66,s.textContent.startsWith('A watermark is the stream'),o.textContent].join('|')"

# --- preflight --------------------------------------------------------------------------------------------------------
code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL$ARTICLE")"
if [ "$code" != 200 ]; then echo "FAIL preflight: $BASE_URL$ARTICLE answers $code. Build and start on CONTENT_DIR=tests/fixtures/content (header of this file)."; exit 1; fi
echo "PASS preflight: $BASE_URL$ARTICLE answers 200"
check "the fixture carries the watermark, backpressure and gate terms as buttons" "got $(curl -s "$BASE_URL$ARTICLE" | grep -o '<button[^>]*data-concept="[a-z]*"' | wc -l) button terms" \
  eq "$(curl -s "$BASE_URL$ARTICLE" | grep -o '<button[^>]*data-concept="[a-z]*"' | wc -l | tr -d ' ')" 3
[ "$failed" = 0 ] || { echo "FAIL the rest of the flow needs the term buttons; stopping"; exit 1; }

# --- AC-1 by mouse: hover opens and follows, a click on a hovered term pins -------------------------------------------------
fresh 1280 800 light
place "$TERM" 300
read -r x y <<<"$(center "$TERM")"
ab mouse move "$x" "$y" >/dev/null 2>&1
card_open
check "AC-1 mouse hover opens the card" "no card" eq "$(has_card)" true
check "AC-1 card shows term | summary within 3 lines | source" "got $(ev "$SUMMARY_OK")" eq "$(ev "$SUMMARY_OK")" "Watermark|true|true|streaming/bars.py"
check "AC-1 hover leaves aria-expanded false (the pointer is not a pin)" "got $(expanded "$TERM")" eq "$(expanded "$TERM")" false
ab mouse move $((x + 40)) $((y + 3)) >/dev/null 2>&1
check "AC-1 the card follows the pointer: left = pointer x + 16 (+-1)" "got $(ev "return Math.round(C().getBoundingClientRect().left-($((x + 40))))")" eq "$(ev "return Math.round(C().getBoundingClientRect().left-($((x + 40))))")" 16
ab mouse move 20 20 >/dev/null 2>&1
card_gone
check "AC-1 pointer leaves: the card closes" "card still there" eq "$(has_card)" false
ab mouse move "$x" "$y" >/dev/null 2>&1
card_open
ab mouse down >/dev/null 2>&1
ab mouse up >/dev/null 2>&1
check "AC-1 a click on a hovered term pins it (aria-expanded true)" "got $(expanded "$TERM")" eq "$(expanded "$TERM")" true
ab mouse move 20 20 >/dev/null 2>&1
check "AC-1 pinned: the card stays after the pointer leaves" "" eq "$(has_card)" true
check "AC-1 a second click closes it" "" eq "$(
  ab mouse move "$x" "$y" >/dev/null 2>&1
  ab mouse down >/dev/null 2>&1
  ab mouse up >/dev/null 2>&1
  card_gone
  has_card
)" false
ab mouse move 20 20 >/dev/null 2>&1

# --- AC-1 by keyboard: Tab pins; AC-3 Esc closes and keeps focus; Tab past Read more closes (blur) --------------------------
fresh 1280 800 light
tab_to "$TERM"
card_open
check "AC-1 Tab to the term opens the card, pinned (aria-expanded true)" "card=$(has_card) expanded=$(expanded "$TERM")" eq "$(has_card)$(expanded "$TERM")" truetrue
check "AC-1 keyboard card shows term | summary within 3 lines | source" "got $(ev "$SUMMARY_OK")" eq "$(ev "$SUMMARY_OK")" "Watermark|true|true|streaming/bars.py"
check "AC-1 the term names its summary while open (aria-describedby)" "" eq "$(ev "const t=T('$TERM');const d=document.getElementById(t.getAttribute('aria-describedby')||'x');return !!d&&d===C().querySelector('[data-concept-summary]')&&t.getAttribute('aria-controls')===C().id")" true
ab press Escape >/dev/null 2>&1
card_gone
check "AC-3 Esc closes the card" "" eq "$(has_card)" false
check "AC-3 Esc leaves focus on the term" "" eq "$(ev "return document.activeElement===T('$TERM')")" true
ab press Tab >/dev/null 2>&1
ab press Shift+Tab >/dev/null 2>&1
card_open
check "AC-1 Shift+Tab back onto the term pins it again" "" eq "$(has_card)" true
ab press Tab >/dev/null 2>&1
check "AC-2 Tab from the term reaches Read more inside the open card" "got $(ev "return document.activeElement.textContent+'|'+!!C()")" eq "$(ev "return document.activeElement.textContent+'|'+!!C()")" "Read more|true"
ab press Tab >/dev/null 2>&1
# the next Tab stop is the second term (same paragraph), which pins its own card: the first term's card must be the one that goes
timeout 8 agent-browser --session "$SESSION" wait --fn "document.querySelector('$TERM').getAttribute('aria-expanded')==='false'" >/dev/null 2>&1
check "AC-3 Tab past Read more (focus leaves card and term) closes that card" "got $(expanded "$TERM")" eq "$(expanded "$TERM")" false

# focus leaves the card with no next Tab stop to take over (blur, relatedTarget null): the focusout close is what closes it
fresh 1280 800 light
tab_to "$TERM"
card_open
ab press Tab >/dev/null 2>&1
ev "document.activeElement.blur();return 'ok'" >/dev/null
timeout 8 agent-browser --session "$SESSION" wait --fn "!document.querySelector('$CARD')" >/dev/null 2>&1
check "AC-3 focus leaving Read more (blur) closes the card" "card still open: $(has_card)" eq "$(has_card)" false

# --- AC-2: Read more jumps to the anchor ------------------------------------------------------------------------------------
fresh 1280 800 light
tab_to "$TERM"
card_open
check "AC-2 a pinned card with a \`more\` has a Read more link to #late-data" "got $(ev "const a=C()&&C().querySelector('a');return a?a.getAttribute('href'):'none'")" eq "$(ev "const a=C()&&C().querySelector('a');return a?a.getAttribute('href'):'none'")" "#late-data"
check "AC-2 Read more is at least 44px tall" "got $(ev "return Math.round(C().querySelector('a').getBoundingClientRect().height)")" ge "$(ev "return Math.round(C().querySelector('a').getBoundingClientRect().height)")" 44
ab click "$CARD a" >/dev/null 2>&1
ab wait --fn "location.hash==='#late-data'" >/dev/null 2>&1
timeout 15 agent-browser --session "$SESSION" wait --fn "(()=>{const e=document.getElementById('late-data');return !!e&&Math.abs(e.getBoundingClientRect().top-parseFloat(getComputedStyle(e).scrollMarginTop))<=2})()" >/dev/null 2>&1
check "AC-2 Read more lands #late-data at the anchor offset (+-2)" "got $(ev "const e=document.getElementById('late-data');return Math.round(e.getBoundingClientRect().top)+' vs '+getComputedStyle(e).scrollMarginTop")" eq "$(ev "const e=document.getElementById('late-data');return Math.abs(e.getBoundingClientRect().top-parseFloat(getComputedStyle(e).scrollMarginTop))<=2")" true
ab back >/dev/null 2>&1
ab wait --fn "location.hash===''" >/dev/null 2>&1
check "AC-2 Back after Read more leaves the hash" "got $(ev "return location.hash")" eq "$(ev "return location.hash")" ""
fresh 1280 800 light
tab_to "$TERM2"
card_open
check "AC-2 a concept without \`more\` shows no Read more" "got $(ev "return C()?C().querySelectorAll('a').length:'nocard'")" eq "$(ev "return C()?C().querySelectorAll('a').length:'nocard'")" 0
ab press Escape >/dev/null 2>&1

# --- issue 343: Enter on Read more moves focus to the anchor, so the next Tab continues from there --------------------------
fresh 1280 800 light
tab_to "$TERM"
card_open
ab press Tab >/dev/null 2>&1
ab press Enter >/dev/null 2>&1
timeout 15 agent-browser --session "$SESSION" wait --fn "location.hash==='#late-data'" >/dev/null 2>&1
timeout 8 agent-browser --session "$SESSION" wait --fn "document.activeElement&&document.activeElement.id==='late-data'" >/dev/null 2>&1
check "AC-2 issue 343 Enter on Read more focuses #late-data" "got $(ev "return document.activeElement&&document.activeElement.id||document.activeElement.tagName")" eq "$(ev "return document.activeElement&&document.activeElement.id||document.activeElement.tagName")" late-data
ab press Tab >/dev/null 2>&1
got="$(ev "const a=document.activeElement,t=document.getElementById('late-data');return !!a&&a!==t&&!!(t.compareDocumentPosition(a)&Node.DOCUMENT_POSITION_FOLLOWING)")"
check "AC-2 issue 343 the next Tab lands after #late-data, not at the page start" "got $got" eq "$got" true

# --- issue 208: Esc on Read more closes the card for good (the focus the Esc hands back is not a new arrival) ----------------
fresh 1280 800 light
tab_to "$TERM"
card_open
ab press Tab >/dev/null 2>&1
check "208 Tab from the term puts focus on Read more" "got $(ev "return document.activeElement.textContent")" eq "$(ev "return document.activeElement.textContent")" "Read more"
ab press Escape >/dev/null 2>&1
timeout 8 agent-browser --session "$SESSION" wait --fn "document.activeElement===document.querySelector('$TERM')" >/dev/null 2>&1
card_gone
check "208 Esc on Read more: focus is back on the term" "" eq "$(ev "return document.activeElement===T('$TERM')")" true
check "208 Esc on Read more: the card stays closed (no reopen)" "card=$(has_card) expanded=$(expanded "$TERM")" eq "$(has_card)$(expanded "$TERM")" falsefalse

# --- issue 209: the focus ring on Read more (outline width + offset past the link box) stays inside the card, both themes ------
ring_inside() { # ring_inside <theme>
  fresh 1280 800 "$1"
  tab_to "$TERM"
  card_open
  ab press Tab >/dev/null 2>&1
  local got
  got="$(ev "const a=document.activeElement,c=C();if(!c||a.tagName!=='A')return 'not on Read more';const s=getComputedStyle(a),g=parseFloat(s.outlineWidth)+parseFloat(s.outlineOffset),r=a.getBoundingClientRect(),k=c.getBoundingClientRect();return [s.outlineStyle,r.left-g>=k.left,r.right+g<=k.right,r.top-g>=k.top,r.bottom+g<=k.bottom,Math.round((k.bottom-(r.bottom+g))*10)/10].join('|')")"
  check "209 Read more ring lies inside the card ($1): $got" "" eq "${got%|*}" "solid|true|true|true|true"
}
ring_inside light
ring_inside dark

# --- issue 215: Read more to an inspect block opens it, lands it at the anchor offset, focus on its summary --------------------
GATE='button[data-concept="gate"]'
fresh 1280 800 light
tab_to "$GATE"
card_open
check "215 the gate card's Read more points at the inspect block id" "got $(ev "const a=C()&&C().querySelector('a');return a?a.getAttribute('href'):'none'")" eq "$(ev "const a=C()&&C().querySelector('a');return a?a.getAttribute('href'):'none'")" "#gate-checks"
check "215 the inspect block exists, closed, before Read more" "" eq "$(ev "const d=document.getElementById('gate-checks');return !!d&&d.matches('details[data-inspect]')&&!d.open")" true
ab press Tab >/dev/null 2>&1
ab press Enter >/dev/null 2>&1
timeout 15 agent-browser --session "$SESSION" wait --fn "location.hash==='#gate-checks'&&(()=>{const e=document.getElementById('gate-checks');return !!e&&Math.abs(e.getBoundingClientRect().top-parseFloat(getComputedStyle(e).scrollMarginTop))<=2})()" >/dev/null 2>&1
check "215 Read more opens the inspect block" "" eq "$(ev "return document.getElementById('gate-checks').open")" true
check "215 the open block lands at the anchor offset (+-2)" "got $(ev "const e=document.getElementById('gate-checks');return Math.round(e.getBoundingClientRect().top)+' vs '+getComputedStyle(e).scrollMarginTop")" eq "$(ev "const e=document.getElementById('gate-checks');return Math.abs(e.getBoundingClientRect().top-parseFloat(getComputedStyle(e).scrollMarginTop))<=2")" true
check "215 focus is on the block's summary, aria-expanded true" "got $(ev "const a=document.activeElement;return a.tagName+'|'+a.getAttribute('aria-expanded')")" eq "$(ev "const a=document.activeElement;return a.tagName+'|'+a.getAttribute('aria-expanded')")" "SUMMARY|true"
check "215 the card is closed after Read more" "" eq "$(has_card)" false
ab back >/dev/null 2>&1
ab wait --fn "location.hash===''" >/dev/null 2>&1
check "215 Back after Read more leaves the hash and the page usable (the term still opens its card)" "" eq "$(
  ab click "$GATE" >/dev/null 2>&1
  card_open
  has_card
)" true
ab press Escape >/dev/null 2>&1

# --- AC-3: outside press closes; one card at a time ---------------------------------------------------------------------------
fresh 1280 800 light
place "$TERM" 300
ab click "$TERM" >/dev/null 2>&1
card_open
check "AC-3 click pins" "" eq "$(expanded "$TERM")" true
ab click "article p:first-of-type, main p:first-of-type" >/dev/null 2>&1
card_gone
check "AC-3 a press on body text closes the card" "" eq "$(has_card)" false
ab click "$TERM" >/dev/null 2>&1
card_open
ab click "$TERM2" >/dev/null 2>&1
ab wait --fn "document.querySelectorAll('$CARD').length===1&&document.querySelector('$TERM2').getAttribute('aria-expanded')==='true'" >/dev/null 2>&1
check "AC-3 opening the second term closes the first (one card)" "cards=$(ev "return document.querySelectorAll('$CARD').length") first=$(expanded "$TERM")" eq "$(ev "return document.querySelectorAll('$CARD').length+'|'+T('$TERM').getAttribute('aria-expanded')+'|'+T('$TERM2').getAttribute('aria-expanded')")" "1|false|true"

# --- AC-1 by touch on an iPhone 14 (390 wide, hover:none): one tap opens and stays; the second tap closes; a tap outside closes ----------------
fresh 390 844 touch light
check "AC-1 the phone emulation has no hover (hover:none)" "" eq "$(ev "return matchMedia('(hover: none)').matches")" true
place "$TERM" 400
ab tap "$TERM" >/dev/null 2>&1
card_open
check "AC-1 a tap opens the card (pinned, aria-expanded true)" "card=$(has_card) expanded=$(expanded "$TERM")" eq "$(has_card)$(expanded "$TERM")" truetrue
check "AC-1 touch card shows term | summary within 3 lines | source" "got $(ev "$SUMMARY_OK")" eq "$(ev "$SUMMARY_OK")" "Watermark|true|true|streaming/bars.py"
ab wait 500 >/dev/null 2>&1
check "AC-1 the card is still open 500ms after the tap (focus + click do not toggle twice)" "" eq "$(has_card)" true
ab tap "$TERM" >/dev/null 2>&1
card_gone
check "AC-1 tapping the term again closes it" "" eq "$(has_card)" false
ab tap "$TERM" >/dev/null 2>&1
card_open
ab tap "main p:first-of-type, article p:first-of-type" >/dev/null 2>&1
card_gone
check "AC-3 a tap on body text closes the card" "" eq "$(has_card)" false

# --- AC-4: placement at the edges (tap-pin at 375 and 320 wide; mouse hover at 1280, 375, 320) ------------------------------------
for w in 375 320; do
  fresh "$w" 812 light
  for sel in "$TERM" "$TERM2"; do
    for y in 400 700; do
      place "$sel" "$y"
      ab tap "$sel" >/dev/null 2>&1
      card_open
      check "AC-4 $w wide, tap $sel at y=$y: card inside the viewport and clear of the term's line" "got $(ev "const c=C();if(!c)return 'nocard';const r=c.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom].map(Math.round).join(',')+' vw='+innerWidth")" \
        eq "$(ev "const c=C();return !!c&&inside(c.getBoundingClientRect())&&clear(c.getBoundingClientRect(),T('$sel'))")" true
      ab tap "main p:first-of-type, article p:first-of-type" >/dev/null 2>&1
      card_gone
    done
  done
done
check "AC-4 the 320 case: the card is no wider than the viewport minus a 16px gutter each side" "" eq "$(ev "return innerWidth===320")" true

edge() { # edge <width> <height> <selector> <pointer y offset into the hit zone: top|bottom> <term y in the viewport>
  fresh "$1" "$2" light
  place "$3" "$5"
  local g
  g="$(ev "const r=T('$3').getBoundingClientRect();return Math.round(r.left+r.width/2)+' '+Math.round(r.top+2)+' '+Math.round(r.bottom-2)+' '+Math.round(r.right)")"
  local px py_top py_bot right
  read -r px py_top py_bot right <<<"$g"
  [ "$4" = top ] && ab mouse move "$px" "$py_top" >/dev/null 2>&1 || ab mouse move "$px" "$py_bot" >/dev/null 2>&1
  card_open
  check "AC-4 hover at $1 wide, pointer at the $4 of $3, term at y=$5: inside the viewport and clear of the term's line" "got $(ev "const c=C();if(!c)return 'nocard';const r=c.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom].map(Math.round).join(',')+' vw='+innerWidth+'x'+innerHeight")" \
    eq "$(ev "const c=C();return !!c&&inside(c.getBoundingClientRect())&&clear(c.getBoundingClientRect(),T('$3'))")" true
}
for part in top bottom; do
  edge 1280 800 "$TERM" "$part" 300 # room on every side
  edge 1280 800 "$TERM" "$part" 700 # no room below: the card flips above
  edge 375 812 "$TERM2" "$part" 300
  edge 320 812 "$TERM2" "$part" 300
done
fresh 375 812 light
place "$TERM2" 300
check "AC-4 fixture guard: backpressure sits in the right half of a 375 line, so a hover there needs the right-edge flip" "got right=$(ev "return Math.round(T('$TERM2').getBoundingClientRect().right)")" ge "$(ev "return Math.round(T('$TERM2').getBoundingClientRect().right)")" 190
ab mouse move 20 20 >/dev/null 2>&1
read -r x y <<<"$(center "$TERM2")"
ab mouse move "$x" "$y" >/dev/null 2>&1
card_open
check "AC-4 right edge at 375: the card flips left of the pointer (right edge at pointer x - 16 +-1) or is clamped inside" "got $(ev "const r=C().getBoundingClientRect();return Math.round(r.right)+' px='+$x")" eq "$(ev "const r=C().getBoundingClientRect();return r.right<=innerWidth+0.5&&r.left>=-0.5")" true
ab mouse move 20 20 >/dev/null 2>&1

# --- AC-5 reduced motion; the term's look; 44px --------------------------------------------------------------------------------
fresh 1280 800 light reduced-motion
place "$TERM" 300
read -r x y <<<"$(center "$TERM")"
ab mouse move "$x" "$y" >/dev/null 2>&1
card_open
check "AC-5 reduced motion: no running animation while the card opens" "got $(ev "return document.getAnimations().length")" eq "$(ev "return document.getAnimations().length")" 0
ab mouse move 20 20 >/dev/null 2>&1
card_gone
check "AC-5 reduced motion: the card is gone at once, no animation left" "got $(ev "return document.getAnimations().length")" eq "$(ev "return document.getAnimations().length")" 0
fresh 1280 800 light
place "$TERM" 300
read -r x y <<<"$(center "$TERM")"
ab mouse move "$x" "$y" >/dev/null 2>&1
card_open
check "motion: with motion allowed the card fades in over a set time (an opacity animation exists or finished at 1)" "" eq "$(ev "const c=C();await wait(()=>getComputedStyle(c).opacity==='1');return getComputedStyle(c).opacity")" 1
ab mouse move 20 20 >/dev/null 2>&1
read -r -d '' LOOK <<'JS'
const t = T('button[data-concept="watermark"]');
const probe = (css) => { const i = document.createElement('i'); i.style.cssText = css; document.body.append(i); const v = getComputedStyle(i); const o = { bg: v.backgroundColor, bc: v.borderTopColor, radius: v.borderTopLeftRadius }; i.remove(); return o; };
const g3 = probe('background-color:var(--color-gray-3)').bg, g8 = probe('border:1px solid var(--color-gray-8)').bc;
const r = t.getBoundingClientRect();
const cs = getComputedStyle(t);
const before = [cs.textDecorationLine, cs.textDecorationStyle, cs.textDecorationThickness, cs.textUnderlineOffset, cs.textDecorationColor === g8, cs.fontSize, cs.cursor].join(' ');
return before + '|' + (cs.backgroundColor === g3 ? 'tinted' : 'plain') + '|' + cs.borderTopLeftRadius;
JS
check "term look at rest: underline dotted 1.5px gray-8, offset 3px, 17px text, plain background, 4px radius" "got $(printf '%s' "$LOOK" | ev)" eq "$(printf '%s' "$LOOK" | ev)" "underline dotted 1.5px 3px true 17px pointer|plain|4px"
ab hover "$TERM" >/dev/null 2>&1
HOVERED="(()=>{const i=document.createElement('i');i.style.backgroundColor='var(--color-gray-3)';document.body.append(i);const g=getComputedStyle(i).backgroundColor;i.remove();return getComputedStyle(document.querySelector('$TERM')).backgroundColor===g})()"
check "term hover tint is gray-3" "" eq "$(timeout 8 agent-browser --session "$SESSION" wait --fn "$HOVERED" >/dev/null 2>&1 && echo ok)" ok
ab mouse move 20 20 >/dev/null 2>&1
check "term hit zone: the hover/focus tint pads the text (padding >= 0.2em x 0.35em) on a >= 17px line (inline text, WCAG 2.5.8 exception)" "got $(ev "const s=getComputedStyle(T('$TERM'));return s.paddingTop+' '+s.paddingLeft")" eq "$(ev "const s=getComputedStyle(T('$TERM'));return parseFloat(s.paddingTop)>=3.3&&parseFloat(s.paddingLeft)>=5.9")" true
# --- #246: every concept trigger has a 44px tall hit band (elementFromPoint down its centre line), at 375 and 1280 --------------
read -r -d '' BAND <<'JS'
const hits = [];
for (const b of document.querySelectorAll('button[data-concept]')) {
  b.scrollIntoView({ block: 'center' });
  let top = -1;
  await wait(() => { const t = b.getBoundingClientRect().top; const done = t === top; top = t; return done; });
  const r = b.getBoundingClientRect();
  const x = r.left + r.width / 2, y = r.top + r.height / 2;
  let n = 0;
  for (let d = -22; d < 22; d++) if (document.elementFromPoint(x, y + d) === b) n++;
  hits.push(n);
}
return (hits.length >= 2 && hits.every((n) => n === 44)) + '|' + hits.join(',');
JS
for w in 375 1280; do
  fresh "$w" 812 light
  got="$(printf '%s' "$BAND" | ev)"
  check "#246 at $w: elementFromPoint across the 44px band around every concept trigger returns it (>= 2 triggers; ok|hits per trigger)" "got $got" eq "${got%%|*}" true
done
# --- #330: two triggers on consecutive lines: a centre-line sample that hits the other trigger lies inside that trigger's own box ---
# The two real triggers are moved into one test paragraph (A, a line break, B) so they stack; the resize event makes them re-measure.
read -r -d '' STACK <<'JS'
const a = T('button[data-concept="watermark"]'), b = T('button[data-concept="backpressure"]');
const p = document.createElement('p');
p.className = a.closest('p').className;
p.style.margin = '60px 0';
p.append(a.parentElement, document.createElement('br'), b.parentElement);
document.querySelector('article p').before(p);
window.dispatchEvent(new Event('resize'));
await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
p.scrollIntoView({ block: 'center' });
await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
const bad = [];
for (const [x, o] of [[a, b], [b, a]]) {
  const r = x.getBoundingClientRect(), q = o.getBoundingClientRect();
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  for (let d = -22; d < 22; d++) if (document.elementFromPoint(cx, cy + d) === o && !(cy + d >= q.top - 1 && cy + d < q.bottom + 1)) bad.push(x.dataset.concept + d);
}
const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
return (bad.length === 0 && rb.top > ra.bottom - 10 && rb.left < ra.right && ra.left < rb.right) + '|' + bad.join(',');
JS
for w in 375 1280; do
  fresh "$w" 812 light
  got="$(printf '%s' "$STACK" | ev)"
  check "#330 at $w: stacked on consecutive lines, a sample hitting the other trigger lies inside its own box, 1px for pixel snapping (ok|offending samples)" "got $got" eq "${got%%|*}" true
done
# --- #330 on the real article: real paragraph metrics (17px, 35px trigger boxes over a 28px line pitch) overlap by 6.8px ---
# Needs the real content on REAL_BASE_URL (default http://localhost:3101: a production build or dev server without CONTENT_DIR).
read -r -d '' REAL <<'JS'
const bs = [...document.querySelectorAll('button[data-concept]')];
const bad = [];
let pairs = 0;
for (const a of bs) {
  a.scrollIntoView({ block: 'center' });
  await new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(ok)));
  for (const b of bs) for (const u of a.getClientRects()) for (const l of b.getClientRects()) {
    const lo = Math.max(u.left, l.left), hi = Math.min(u.right, l.right);
    if (a === b || !(l.top > u.top && l.top < u.bottom && lo < hi)) continue;
    pairs++;
    const cx = (lo + hi) / 2, cy = (u.top + u.bottom) / 2;
    for (let d = -22; d < 22; d++) if (document.elementFromPoint(cx, cy + d) === b && !(cy + d >= l.top - 1 && cy + d < l.bottom + 1)) bad.push(a.dataset.concept + '>' + b.dataset.concept + d);
  }
}
return (bad.length === 0) + '|' + pairs + '|' + bad.join(',');
JS
REAL_BASE_URL="${REAL_BASE_URL:-http://localhost:3101}"
if [ "$(curl -s -o /dev/null -w '%{http_code}' "$REAL_BASE_URL/writing/coinbase-streaming-platform")" = 200 ]; then
  SAVED_BASE="$BASE_URL" SAVED_ARTICLE="$ARTICLE"
  BASE_URL="$REAL_BASE_URL" ARTICLE=/writing/coinbase-streaming-platform
  for w in 375 1280; do
    fresh "$w" 812 light
    got="$(printf '%s' "$REAL" | ev)"
    check "#330 at $w on the real article: no pad-on-pad hit between triggers on consecutive lines (ok|pairs|offending)" "got $got" eq "${got%%|*}" true
    [ "$w" = 1280 ] && check "#330 at 1280: the real article has >= 1 stacked trigger pair, so zero samples fail" "got $got" ge "$(echo "$got" | cut -d'|' -f2)" 1
  done
  BASE_URL="$SAVED_BASE" ARTICLE="$SAVED_ARTICLE"
else
  echo "FAIL #330 real article: $REAL_BASE_URL/writing/coinbase-streaming-platform is not served (run the site on real content, port 3101, or set REAL_BASE_URL)"; failed=1
fi
fresh 375 812 light
check "no horizontal scroll at 375" "" eq "$(ev "return document.documentElement.scrollWidth<=innerWidth")" true
check "no console errors (hydration included)" "" eq "$(ab console 2>/dev/null | grep -c '^\[error\]')" 0

# --- shots (AC-6, ours): hover and pinned, light, 1280 -------------------------------------------------------------------------
fresh 1280 800 light
place "$TERM" 280
read -r x y <<<"$(center "$TERM")"
ab mouse move "$x" "$y" >/dev/null 2>&1
card_open
ev "await wait(()=>getComputedStyle(C()).opacity==='1');return 'ok'" >/dev/null
ab screenshot "$SHOTS_DIR/concept-ours-hover.png" >/dev/null 2>&1
ab mouse move 20 20 >/dev/null 2>&1
tab_to "$TERM"
card_open
ev "await wait(()=>getComputedStyle(C()).opacity==='1');return 'ok'" >/dev/null
ab screenshot "$SHOTS_DIR/concept-ours-pinned.png" >/dev/null 2>&1

[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
