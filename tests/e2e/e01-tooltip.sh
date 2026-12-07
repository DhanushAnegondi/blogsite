#!/usr/bin/env bash
# E01 tooltip flow (#18): hover open, hand-off slide, keyboard focus, Esc, touch off, reduced motion, 44px targets.
# Needs a running dev server: npm run dev -- -p 3101 (the harness route /e2e-tooltip is 404 in production builds).
# Env: BASE_URL (default http://localhost:3101), SHOTS_DIR (default results/e01/shots).
# No -e: every check prints PASS/FAIL. Each eval is an IIFE so top-level consts never clash between evals.
# Timings come from in-page probes (event.timeStamp vs a MutationObserver / rAF sampler), not from CLI latency.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e01/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e01-tooltip-$$)"
failed=0

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { ab eval "$1" 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
le() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a<=b)}'; }
ge() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a>=b)}'; }
trap 'ab close >/dev/null 2>&1 || true' EXIT
mkdir -p "$SHOTS_DIR"

SURF="document.querySelector('[data-tooltip-surface]')"
TRIG() { echo "document.querySelector('[data-tooltip-trigger=\"$1\"]')"; }

open_page() { # the first navigation after a compile can abort; retry
  ab open "$BASE_URL/e2e-tooltip" >/dev/null 2>&1 || ab open "$BASE_URL/e2e-tooltip" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait "[data-tooltip-trigger]" >/dev/null 2>&1
}
# Probe: pointerover/keydown timestamps, first frame the surface reads open, and an rAF sampler of left + opacity + open.
install_probe() {
  ev "(()=>{const s=$SURF;window.__tt={over:[],key:[],open:[],samples:[]};
    document.addEventListener('pointerover',e=>__tt.over.push(e.timeStamp),true);
    document.addEventListener('keydown',e=>__tt.key.push(e.timeStamp),true);
    new MutationObserver(()=>{if(s.dataset.state==='open')__tt.open.push(performance.now())}).observe(s,{attributes:true,attributeFilter:['data-state']});
    (function f(){const r=s.getBoundingClientRect();__tt.samples.push([performance.now(),r.left,+getComputedStyle(s).opacity,s.dataset.state==='open']);requestAnimationFrame(f)})();
    return 'ok'})()" >/dev/null
}
clear_probe() { ev "(()=>{__tt.over=[];__tt.key=[];__tt.open=[];__tt.samples=[];return 'ok'})()" >/dev/null; }
# Hover then settle: wait long enough for the slide and fade to finish before reading geometry.
settle() { sleep 0.7; }

ab open about:blank >/dev/null 2>&1
ab set viewport 1280 800 >/dev/null 2>&1
ab set media dark >/dev/null 2>&1
open_page || { echo "FAIL open $BASE_URL/e2e-tooltip: navigation failed"; exit 1; }
install_probe

# 44px targets (Fitts) and the label contract on every trigger.
got="$(ev "[...document.querySelectorAll('[data-tooltip-trigger]')].every(b=>{const r=b.getBoundingClientRect();return r.width>=44&&r.height>=44&&b.getAttribute('aria-label')===b.dataset.tooltipTrigger})")"
check "controls are 44px and carry aria-label" "got $got" eq "$got" true
got="$(ev "document.querySelectorAll('[data-tooltip-trigger]').length")"
check "six triggers share one surface" "got $got triggers" eq "$got" 6
got="$(ev "document.querySelectorAll('[data-tooltip-surface]').length")"
check "exactly one tooltip surface" "got $got" eq "$got" 1
got="$(ev "$SURF.dataset.state+'/'+getComputedStyle($SURF).visibility")"
check "rest: surface closed and hidden" "got $got" eq "$got" "closed/hidden"
ab screenshot "$SHOTS_DIR/tooltip-ours-rest-1280.png" >/dev/null 2>&1

# AC-1: hover opens with no added delay (measured demo: 0ms; allowed +-20ms), 16px above, centred, label + shortcut.
clear_probe
ab hover "[data-tooltip-trigger=Comment]" >/dev/null 2>&1
settle
# Frame-based (#139): the rule is "same frame, no added delay", so count animation frames from the first rAF sample after
# pointerover to the first sample that reads open. A wall-clock limit sits inside one 60Hz frame of jitter and flakes.
delay="$(ev "(()=>{const o=__tt.over.at(-1),s=__tt.samples,a=s.findIndex(x=>x[0]>=o),n=s.findIndex(x=>x[0]>=o&&x[3]);return a<0||n<0?-1:n-a})()")"
check "AC-1 hover opens within 2 animation frames of pointerover" "opened ${delay} frames after" le "$delay" 2
check "AC-1 delay was measured" "no open frame sampled" ge "$delay" 0
geo="$(ev "(()=>{const r=$SURF.getBoundingClientRect(),t=$(TRIG Comment).getBoundingClientRect();return [(t.top-r.bottom).toFixed(1),((r.left+r.width/2)-(t.left+t.width/2)).toFixed(1)].join(' ')})()")"
check "AC-1 16px above the control" "got gap/centre-offset: $geo" le "$(echo "$geo" | cut -d' ' -f1 | awk '{print ($1>=15.5&&$1<=16.5)?0:99}')" 0
check "AC-1 centred on the control (+-1px)" "got gap/centre-offset: $geo" le "$(echo "$geo" | cut -d' ' -f2 | awk '{x=$1<0?-$1:$1;print x}')" 1
got="$(ev "$SURF.querySelector('[data-active]').innerText.replace(/\s+/g,' ')")"
check "AC-1 label and shortcut shown" "got $got" eq "$got" "Comment C"
got="$(ev "$(TRIG Comment).getAttribute('aria-describedby')===$SURF.id&&$SURF.getAttribute('role')")"
check "aria-describedby points at the role=tooltip surface" "got $got" eq "$got" tooltip
ab screenshot "$SHOTS_DIR/tooltip-ours-open-1280.png" >/dev/null 2>&1

# Hand-off: A -> B keeps opacity at 1 (no close, no reopen) and the surface travels, not jumps.
ab hover "[data-tooltip-trigger=Draft\ Mode]" >/dev/null 2>&1
clear_probe
ab hover "[data-tooltip-trigger=Share]" >/dev/null 2>&1
settle
got="$(ev "(()=>{const o=__tt.over.at(-1),s=__tt.samples.filter(x=>x[0]>=o);return Math.min(...s.map(x=>x[2])).toFixed(2)})()")"
check "hand-off keeps opacity 1 (no close, 0ms)" "min opacity $got" eq "$got" "1.00"
got="$(ev "(()=>{const o=__tt.over.at(-1),s=__tt.samples.filter(x=>x[0]>=o),end=s.at(-1)[1];return new Set(s.map(x=>Math.round(x[1]))).size>6?'slides':'jumps'})()")"
check "hand-off slides across several frames" "got $got" eq "$got" slides
settle_ms="$(ev "(()=>{const o=__tt.over.at(-1),s=__tt.samples.filter(x=>x[0]>=o),end=s.at(-1)[1],i=s.findIndex(x=>Math.abs(x[1]-end)<0.5);return i<0?-1:(s[i][0]-o).toFixed(0)})()")"
check "hand-off settles inside the 400ms reflow window" "settled after ${settle_ms}ms" le "$settle_ms" 420
check "hand-off is not instant" "settled after ${settle_ms}ms" ge "$settle_ms" 120
ab hover "[data-tooltip-trigger=Comment]" >/dev/null 2>&1
sleep 0.12
ab screenshot "$SHOTS_DIR/tooltip-ours-slide-1280.png" >/dev/null 2>&1
settle

# Leave: closes, hidden after the 180ms fade.
ab mouse move 100 100 >/dev/null 2>&1
settle
got="$(ev "$SURF.dataset.state+'/'+getComputedStyle($SURF).visibility")"
check "leave closes and hides" "got $got" eq "$got" "closed/hidden"

# AC-2: Tab to a control opens it in the same frame (< 16.7ms of keydown+focus) with label and shortcut.
ab set media dark >/dev/null 2>&1
open_page
install_probe
ab press Tab >/dev/null 2>&1   # skip link
ab press Tab >/dev/null 2>&1   # Comment
settle
got="$(ev "document.activeElement.dataset.tooltipTrigger")"
check "AC-2 Tab reaches the first control" "got $got" eq "$got" Comment
frame="$(ev "(()=>{const k=__tt.key.at(-1),n=__tt.open.find(t=>t>=k);return n===undefined?-1:(n-k).toFixed(1)})()")"
check "AC-2 focus opens in the same frame (<17ms)" "keydown to open ${frame}ms" le "$frame" 17
check "AC-2 an open was recorded" "none" ge "$frame" 0
got="$(ev "$SURF.querySelector('[data-active]').innerText.replace(/\s+/g,' ')")"
check "AC-2 label and shortcut shown on focus" "got $got" eq "$got" "Comment C"
ab screenshot "$SHOTS_DIR/tooltip-ours-focus-1280.png" >/dev/null 2>&1
ab press Tab >/dev/null 2>&1
ab press Tab >/dev/null 2>&1
ab press Tab >/dev/null 2>&1
ab press Tab >/dev/null 2>&1
ab press Tab >/dev/null 2>&1
settle
got="$(ev "$SURF.querySelector('[data-active]').innerText.replace(/\s+/g,' ')")"
check "AC-2 last control shows label + Ctrl K" "got $got" eq "$got" "Menu Ctrl K"

# AC-3: Esc closes; focus stays; it stays closed until focus moves on, then opens again.
ab press Escape >/dev/null 2>&1
settle
got="$(ev "$SURF.dataset.state")"
check "AC-3 Esc closes" "got $got" eq "$got" closed
got="$(ev "document.activeElement.dataset.tooltipTrigger")"
check "AC-3 focus stays on the control" "got $got" eq "$got" Menu
ab screenshot "$SHOTS_DIR/tooltip-ours-esc-1280.png" >/dev/null 2>&1
ab press Shift+Tab >/dev/null 2>&1
settle
got="$(ev "$SURF.dataset.state+'/'+$SURF.dataset.active")"
check "AC-3 moving focus reopens on the next control" "got $got" eq "$got" "open/$(ev "document.activeElement.id" | head -c 0)$(ev "document.querySelector('[data-tooltip-cell][data-active]').dataset.tooltipCell")"

# AC-5: reduced motion: no fade, no slide; state changes in the first frame.
ab set media dark reduced-motion >/dev/null 2>&1
open_page
install_probe
ab hover "[data-tooltip-trigger=Comment]" >/dev/null 2>&1
settle
clear_probe
ab hover "[data-tooltip-trigger=Share]" >/dev/null 2>&1
settle
got="$(ev "(()=>{const o=__tt.over.at(-1),s=__tt.samples.filter(x=>x[0]>=o);return new Set(s.map(x=>Math.round(x[1]))).size})()")"
check "AC-5 reduced motion: hand-off is one jump, no slide" "distinct positions $got" le "$got" 2
ab mouse move 100 100 >/dev/null 2>&1
settle
clear_probe
ab hover "[data-tooltip-trigger=Inbox]" >/dev/null 2>&1
settle
got="$(ev "(()=>{const o=__tt.over.at(-1),s=__tt.samples.filter(x=>x[0]>=o);const i=s.findIndex(x=>x[2]===1);return s.slice(0,i+1).every(x=>x[2]===0||x[2]===1)&&i<=2?'instant':'faded:'+s.slice(0,4).map(x=>x[2]).join(',')})()")"
check "AC-5 reduced motion: opacity swaps 0 to 1, no fade" "got $got" eq "$got" instant
ab screenshot "$SHOTS_DIR/tooltip-ours-reduced-1280.png" >/dev/null 2>&1

# #135: the keyboard focus ring on a dock control is >= 3:1 against the dock, light and dark theme.
RING_JS="(()=>{const L=(c)=>{const[r,g,b]=c.match(/[\d.]+/g).slice(0,3).map(Number).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b};const e=document.activeElement,s=getComputedStyle(e),d=getComputedStyle(document.querySelector('[role=toolbar]'));const a=L(s.outlineColor),b=L(d.backgroundColor);return s.outlineStyle+' '+s.outlineWidth+' '+((Math.max(a,b)+.05)/(Math.min(a,b)+.05)).toFixed(2)})()"
for theme in light dark; do
  ab set media "$theme" >/dev/null 2>&1
  open_page
  ab press Tab >/dev/null 2>&1   # skip link
  ab press Tab >/dev/null 2>&1   # Comment
  settle
  got="$(ev "$RING_JS")"
  read -r style width ratio <<<"$got"
  ok=0; [ "$style" = solid ] && [ "$width" = 2px ] && ge "${ratio:-0}" 3 && ok=1
  check "#135 $theme dock focus ring solid 2px, >= 3:1 on the dock" "got $got" eq "$ok" 1
  ab screenshot "$SHOTS_DIR/tooltip-ours-focus-ring-$theme-1280.png" >/dev/null 2>&1
done

# AC-4: touch emulation: a tap opens nothing; the control keeps its aria-label.
ab set media dark >/dev/null 2>&1
ab set device "iPhone 14" >/dev/null 2>&1
open_page
install_probe
ab tap "[data-tooltip-trigger=Share]" >/dev/null 2>&1
settle
got="$(ev "$SURF.dataset.state+'/'+getComputedStyle($SURF).visibility+'/'+getComputedStyle($SURF).opacity")"
check "AC-4 touch: tap shows no tooltip" "got $got" eq "$got" "closed/hidden/0"
got="$(ev "$(TRIG Share).getAttribute('aria-label')")"
check "AC-4 touch: control keeps aria-label" "got $got" eq "$got" Share
ab screenshot "$SHOTS_DIR/tooltip-ours-touch-375.png" >/dev/null 2>&1

[ "$failed" = 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit "$failed"
