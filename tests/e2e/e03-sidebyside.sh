#!/usr/bin/env bash
# E03 palette vs the skiper92 demo (#63): six states shot on both sides at 1440x900 dark, joined into pairs (AC-1); the
# open/close timing and curve read from getAnimations() (AC-2); the fixes of the differences table (AC-3): mouse hover
# selects a row, Home/End take the selection only at the caret's edge, a 40px scroll-edge mask; two guards (scroll and
# touch never steal the selection); the six states again under reduced motion with nothing running and the mask static
# (AC-4). The demo is observed only (INV-19): its DOM is read for rects and roles, its source is never opened or saved.
# Needs a dev server on the search fixture, and network for the demo (if the demo is gone the P2 study shots stand in):
#   CONTENT_DIR=tests/fixtures/search-content npm run dev -- -p 3103
# Env: BASE_URL (default http://localhost:3103), SHOTS_DIR (default results/e03/shots), DEMO_URL, P2_SHOTS.
# No -e: every check prints PASS/FAIL. Waits are conditions (dialog open, status text, rects stable), never a fixed threshold.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3103}"
SHOTS_DIR="${SHOTS_DIR:-results/e03/shots}"
DEMO_URL="${DEMO_URL:-https://skiper-ui.com/v1/skiper92}"
P2_SHOTS="${P2_SHOTS:-D:/Projects/WebDesign/Blogsite/results/p2-study/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e03-sbs-$$)"
DEMO="$(agent-browser session id --scope worktree --prefix e03-sbs-demo-$$)"
failed=0
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
# Git Bash rewrites a lone "/" into a Windows path; keys and selectors go through untouched.
ab() { MSYS2_ARG_CONV_EXCL='*' agent-browser --session "$SESSION" "$@"; }
dab() { MSYS2_ARG_CONV_EXCL='*' agent-browser --session "$DEMO" "$@"; }
js() { printf '(async () => {\n%s\n})()' "$1"; }
ev() { js "$*" | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
dev() { js "$*" | dab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
trap 'ab close >/dev/null 2>&1; dab close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <path> <width> <height> [media...]: a clean, hydrated page at a size
  local path="$1" w="$2" h="$3"
  shift 3
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$w" "$h" >/dev/null 2>&1
  ab set media "${THEME:-light}" "$@" >/dev/null 2>&1
  ab open "$BASE_URL$path" >/dev/null 2>&1 || ab open "$BASE_URL$path" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait --fn "document.querySelector('[data-theme-toggle]')!==null" >/dev/null 2>&1
}
until_open() { ev "const d=()=>document.querySelector('[data-palette-dialog]');for(let i=0;i<200;i++){const p=document.querySelector('[data-palette-panel]');if(d()?.open&&p&&p.getAnimations().length===0)return 'open';await new Promise(r=>setTimeout(r,50))}return 'timeout'"; }
open_k() { ab press Control+k >/dev/null 2>&1; until_open >/dev/null; }
STATUS="document.querySelector('[data-palette-dialog] [role=status]')"
until_status() { ev "for(let i=0;i<200;i++){if($STATUS?.textContent===\`$1\`)return 'ok';await new Promise(r=>setTimeout(r,50))}return 'timeout: '+$STATUS?.textContent"; }
query() { ab fill "[data-palette-input]" "$1" >/dev/null 2>&1; until_status "$2" >/dev/null; }
OPTS="[...document.querySelectorAll('[data-results] [role=listbox] [role=option]')]"
SEL="$OPTS.findIndex(x=>x.getAttribute('aria-selected')==='true')"
INPUT="document.querySelector('[data-palette-input]')"
BOX="document.querySelector('[data-results]')"
# atTop|atEnd|--mt|--mb on the results box
MASK="const r=$BOX,s=getComputedStyle(r);return r.dataset.atTop+'|'+r.dataset.atEnd+'|'+s.getPropertyValue('--mt').trim()+'|'+s.getPropertyValue('--mb').trim()"
until_mask() { ev "for(let i=0;i<100;i++){const r=$BOX;if(r&&r.dataset.atTop===\`$1\`)break;await new Promise(r=>setTimeout(r,20))}$MASK"; }
# Settled: option count, selection, listbox and focused-element rects and running animations unchanged for 8 polls.
SETTLE="const r=e=>{if(!e)return'-';const b=e.getBoundingClientRect();return [b.x,b.y,b.width,b.height].map(Math.round).join(',')};const sig=()=>{const o=[...document.querySelectorAll('[role=option]')];return o.length+'/'+o.findIndex(x=>x.getAttribute('aria-selected')==='true')+'/'+r(document.querySelector('[role=listbox]'))+'/'+r(document.activeElement)+'/'+document.getAnimations().filter(a=>a.playState==='running').length};let last='',same=0;for(let i=0;i<200&&same<8;i++){await new Promise(r=>setTimeout(r,60));const s=sig();same=s===last?same+1:0;last=s}return last"
STATES="closed open typing selection empty esc"

# --- AC-1: the demo side (observe only) ------------------------------------------------------------------------------------
dab open about:blank >/dev/null 2>&1
dab set viewport 1440 900 >/dev/null 2>&1
dab set media dark >/dev/null 2>&1
dab open "$DEMO_URL" >/dev/null 2>&1 || dab open "$DEMO_URL" >/dev/null 2>&1 # the first navigation off about:blank can abort
dab wait --load load >/dev/null 2>&1
TRIG="[...document.querySelectorAll('button')].find(b=>b.textContent.startsWith('Find'))"
got="$(dev "for(let i=0;i<100&&!$TRIG;i++)await new Promise(r=>setTimeout(r,100));const b=$TRIG?.getBoundingClientRect();return b?Math.round(b.width)+'x'+Math.round(b.height):'none'")"
check "ACK the demo still serves the measured 192x32 trigger" "got $got" eq "$got" "192x32"
if [ "$got" = "192x32" ]; then
  dev "$SETTLE" >/dev/null
  dab screenshot "$SHOTS_DIR/palette-closed-demo.png" >/dev/null 2>&1
  dev "$TRIG.click()" >/dev/null; dev "$SETTLE" >/dev/null
  dab screenshot "$SHOTS_DIR/palette-open-demo.png" >/dev/null 2>&1
  dab keyboard type cal >/dev/null 2>&1; dev "$SETTLE" >/dev/null
  dab screenshot "$SHOTS_DIR/palette-typing-demo.png" >/dev/null 2>&1
  dab press Control+a >/dev/null 2>&1; dab press Backspace >/dev/null 2>&1
  dab press ArrowDown >/dev/null 2>&1; dab press ArrowDown >/dev/null 2>&1; dev "$SETTLE" >/dev/null
  dab screenshot "$SHOTS_DIR/palette-selection-demo.png" >/dev/null 2>&1
  dab keyboard type zxqvjk >/dev/null 2>&1; dev "$SETTLE" >/dev/null
  dab screenshot "$SHOTS_DIR/palette-empty-demo.png" >/dev/null 2>&1
  dab press Escape >/dev/null 2>&1; dev "$SETTLE" >/dev/null
  dab screenshot "$SHOTS_DIR/palette-esc-demo.png" >/dev/null 2>&1
else
  echo "NOTE demo unreachable or changed: P2 study shots stand in for closed/open/typing/empty; selection and esc unpaired"
  for p in closed:page open:open typing:query empty:empty; do cp "$P2_SHOTS/command-search-${p#*:}-1440.png" "$SHOTS_DIR/palette-${p%%:*}-demo.png"; done
fi
dab close >/dev/null 2>&1

# --- AC-1: our side, same states, dark (paired) and light ------------------------------------------------------------------
shoot_ours() { # shoot_ours <suffix>
  fresh / 1440 900
  ev "$SETTLE" >/dev/null; ab screenshot "$SHOTS_DIR/palette-closed-$1.png" >/dev/null 2>&1
  open_k; until_status "Recent articles and series" >/dev/null; ev "$SETTLE" >/dev/null
  ab screenshot "$SHOTS_DIR/palette-open-$1.png" >/dev/null 2>&1
  ab keyboard type pip >/dev/null 2>&1; ev "$SETTLE" >/dev/null
  ab screenshot "$SHOTS_DIR/palette-typing-$1.png" >/dev/null 2>&1
  ab press Control+a >/dev/null 2>&1; ab press Backspace >/dev/null 2>&1
  ab press ArrowDown >/dev/null 2>&1; ab press ArrowDown >/dev/null 2>&1; ev "$SETTLE" >/dev/null
  ab screenshot "$SHOTS_DIR/palette-selection-$1.png" >/dev/null 2>&1
  ab keyboard type zxqvjk >/dev/null 2>&1; until_status "No results" >/dev/null; ev "$SETTLE" >/dev/null
  ab screenshot "$SHOTS_DIR/palette-empty-$1.png" >/dev/null 2>&1
  ab press Escape >/dev/null 2>&1; ev "$SETTLE" >/dev/null
  ab screenshot "$SHOTS_DIR/palette-esc-$1.png" >/dev/null 2>&1
}
THEME=dark shoot_ours ours
THEME=light shoot_ours ours-light
n=0
for s in $STATES; do
  [ -f "$SHOTS_DIR/palette-$s-demo.png" ] || continue
  ffmpeg -loglevel error -y -i "$SHOTS_DIR/palette-$s-demo.png" -i "$SHOTS_DIR/palette-$s-ours.png" -filter_complex hstack "$SHOTS_DIR/palette-$s-pair.png" && n=$((n + 1))
done
check "AC-1 pair composites written (6, or 4 on the P2 fallback)" "got $n" [ "$n" -ge 4 ]

# --- AC-2: open 400ms, close 180ms, one curve ------------------------------------------------------------------------------
fresh / 1280 800
got="$(ev "document.querySelector('[data-rail] [data-search]').click();for(let i=0;i<200&&!document.querySelector('[data-palette-dialog]')?.open;i++)await new Promise(r=>setTimeout(r,10));const t=[document.querySelector('[data-palette-panel]'),document.querySelector('[data-palette-content]')].flatMap(e=>e.getAnimations().map(a=>a.effect.getTiming()));return t.map(x=>x.duration).join(',')+'|'+[...new Set(t.map(x=>x.easing))].join(',')")"
check "AC-2 open: panel 400ms, content 180ms, all on cubic-bezier(0.23, 1, 0.32, 1)" "got $got" eq "$got" "400,180|cubic-bezier(0.23, 1, 0.32, 1)"
until_open >/dev/null
got="$(ev "const d=document.querySelector('[data-palette-dialog]');d.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));const p=document.querySelector('[data-palette-panel]');for(let i=0;i<200&&p.getAnimations().length===0&&d.open;i++)await new Promise(r=>setTimeout(r,5));return p.getAnimations().map(a=>a.effect.getTiming().duration+' '+a.effect.getTiming().easing).join(',')")"
check "AC-2 close: panel 180ms on the same curve" "got $got" eq "$got" "180 cubic-bezier(0.23, 1, 0.32, 1)"

# --- AC-3 fixes: hover, Home/End ---------------------------------------------------------------------------------------------
fresh / 1280 800
open_k
until_status "Recent articles and series" >/dev/null
xy="$(ev "const b=$OPTS[1].getBoundingClientRect();return Math.round(b.x+b.width/2)+' '+Math.round(b.y+b.height/2)")"
ab mouse move ${xy% *} ${xy#* } >/dev/null 2>&1
got="$(ev "for(let i=0;i<50&&$SEL!==1;i++)await new Promise(r=>setTimeout(r,20));return $SEL")"
check "AC-3 hover selects row 2" "got $got" eq "$got" "1"
ab mouse move 5 5 >/dev/null 2>&1
ab press End >/dev/null 2>&1
got="$(ev "return $SEL+'|'+$OPTS.length")"
check "AC-3 End selects the last row (empty query)" "got $got" eq "$got" "7|8"
ab fill "[data-palette-input]" pipe >/dev/null 2>&1
ev "for(let i=0;i<200&&!/result/.test($STATUS?.textContent);i++)await new Promise(r=>setTimeout(r,50))" >/dev/null
ab press ArrowDown >/dev/null 2>&1; ab press ArrowDown >/dev/null 2>&1
ab press ArrowLeft >/dev/null 2>&1; ab press ArrowLeft >/dev/null 2>&1
ab press Home >/dev/null 2>&1
got="$(ev "return $INPUT.selectionStart+'|'+$SEL")"
ab press Home >/dev/null 2>&1
got="$got|$(ev "return $SEL")"
check "AC-3 Home mid-text moves the caret only (row 3 kept); a second Home selects row 1" "got $got" eq "$got" "0|2|0"

# --- AC-3 fixes: the 40px scroll-edge mask ------------------------------------------------------------------------------------
query pipeline "12 results"
got="$(until_mask true)"
check "AC-3 mask absent at rest (pipeline, scrollTop 0)" "got $got" eq "$(echo "$got" | cut -d"|" -f1,3)" "true|0px"
check "AC-3 bottom mask at rest on pipeline (more rows below)" "got $got" eq "$(echo "$got" | cut -d'|' -f2,4)" "false|40px"
ev "$BOX.scrollTop=100" >/dev/null
got="$(until_mask false)"
check "AC-3 mask on scrolled list (top fade 40px)" "got $got" eq "$(echo "$got" | cut -d'|' -f1,3)" "false|40px"
ev "const r=$BOX;r.scrollTop=r.scrollHeight" >/dev/null
ev "for(let i=0;i<100&&$BOX.dataset.atEnd!=='true';i++)await new Promise(r=>setTimeout(r,20))" >/dev/null
query idempotent "1 result"
got="$(until_mask true)"
check "AC-3 no mask after narrowing to a short list" "got $got" eq "$(echo "$got" | cut -d'|' -f3,4)" "0px|0px"
ab screenshot "$SHOTS_DIR/palette-mask-1280.png" >/dev/null 2>&1
# The keyboard-selected row stays clear of a showing fade (40px at each edge), going down and back up.
CLEAR="const r=$BOX,b=r.getBoundingClientRect(),o=$OPTS[$SEL].getBoundingClientRect(),t=r.dataset.atTop==='true'?0:40,e=r.dataset.atEnd==='true'?0:40;return $SEL+'|'+(o.top>=b.top+t-1&&o.bottom<=b.bottom-e+1)+'|top '+Math.round(o.top-b.top)+' bottom '+Math.round(b.bottom-o.bottom)"
query pipeline "12 results"
for _ in 1 2 3 4 5 6 7 8; do ab press ArrowDown >/dev/null 2>&1; done
ev "$SETTLE" >/dev/null
got="$(ev "$CLEAR")"
check "AC-3 Down x8 on pipeline: selected row 9 clear of the bottom fade" "got $got" eq "$(echo "$got" | cut -d'|' -f1,2)" "8|true"
ab press End >/dev/null 2>&1 # caret is at the end of the query, so End takes the last row and scrolls to the bottom
bad=""
for _ in $(seq 20); do # walk up to row 1: each step's row clear of the top fade
  ev "$SETTLE" >/dev/null
  got="$(ev "$CLEAR")"
  [ "$(echo "$got" | cut -d'|' -f2)" = true ] || bad="$bad [$got]"
  [ "${got%%|*}" = 0 ] && break
  ab press ArrowUp >/dev/null 2>&1
done
check "AC-3 then End and Up to row 1: every selected row clear of the fades" "failing:$bad" [ -z "$bad" ]

# --- Guards: the selection is never stolen by a still pointer or by touch -----------------------------------------------------
fresh / 1280 800
open_k
until_status "Recent articles and series" >/dev/null
xy="$(ev "const b=$OPTS[3].getBoundingClientRect();return Math.round(b.x+b.width/2)+' '+Math.round(b.y+b.height/2)")"
ab mouse move ${xy% *} ${xy#* } >/dev/null 2>&1 # parked where row 4 is; pipeline reflows rows under it
query pipeline "12 results"
ab press ArrowDown >/dev/null 2>&1; ab press ArrowDown >/dev/null 2>&1
ab mouse wheel 200 >/dev/null 2>&1
# Some browsers send a pointermove at the same spot when content scrolls under the pointer: replay one.
got="$(ev "const r=$BOX;for(let i=0;i<50&&r.scrollTop===0;i++)await new Promise(r=>setTimeout(r,20));const u=document.elementFromPoint(${xy% *},${xy#* })?.closest('[role=option]');u?.dispatchEvent(new PointerEvent('pointermove',{pointerType:'mouse',clientX:${xy% *},clientY:${xy#* },bubbles:true}));await new Promise(r=>requestAnimationFrame(r));return (r.scrollTop>0)+'|'+($OPTS.indexOf(u)!==2)+'|'+$SEL")"
check "Guard scroll does not steal keyboard selection (row 3 kept)" "got $got" eq "$got" "true|true|2"
fresh / 375 812
open_k
until_status "Recent articles and series" >/dev/null
got="$(ev "const o=$OPTS;for(const x of o.slice(1,6)){const b=x.getBoundingClientRect();x.dispatchEvent(new PointerEvent('pointermove',{pointerType:'touch',clientX:b.x+20,clientY:b.y+10,bubbles:true}))}await new Promise(r=>requestAnimationFrame(r));return $SEL+'|'+location.pathname")"
check "Guard touch drag at 375 selects nothing" "got $got" eq "$got" "0|/"

# --- AC-4: reduced motion, the six states with nothing running, the mask static ----------------------------------------------
RUN="document.getAnimations().filter(a=>a.playState==='running').length"
fresh / 1440 900 reduced-motion
r="$(ev "return $RUN")"
open_k; until_status "Recent articles and series" >/dev/null
r="$r,$(ev "return $RUN+':'+$SEL")"
ab keyboard type pip >/dev/null 2>&1; ev "for(let i=0;i<200&&!/result/.test($STATUS?.textContent);i++)await new Promise(r=>setTimeout(r,50))" >/dev/null
r="$r,$(ev "return $RUN+':'+$SEL")"
ab press Control+a >/dev/null 2>&1; ab press Backspace >/dev/null 2>&1; until_status "Recent articles and series" >/dev/null
ab press ArrowDown >/dev/null 2>&1; ab press ArrowDown >/dev/null 2>&1
r="$r,$(ev "return $RUN+':'+$SEL")"
ab keyboard type zxqvjk >/dev/null 2>&1; until_status "No results" >/dev/null
r="$r,$(ev "return $RUN+':'+!!document.querySelector('[data-results] svg, [data-results] img')")"
ab press Escape >/dev/null 2>&1
r="$r,$(ev "return $RUN+':'+document.querySelector('[data-palette-dialog]')?.open")"
check "AC-4 reduced motion: closed, open, typing, selection, empty, esc with zero running animations" "got $r" eq "$r" "0,0:0,0:0,0:2,0:true,0:false"
open_k
query pipeline "12 results"
got="$(ev "const r=$BOX;r.scrollTop=100;await new Promise(f=>requestAnimationFrame(()=>requestAnimationFrame(f)));return r.getAnimations().length+'|'+getComputedStyle(r).getPropertyValue('--mt').trim()+'|'+getComputedStyle(r).transitionDuration")"
check "AC-4 reduced motion mask static (no animation, --mt 40px on the next frame)" "got $got" eq "$got" "0|40px|0s"

exit $failed
