#!/usr/bin/env bash
# E05 Image trail flow (#37, moved by #177): stickers over empty areas of /design ONLY (user order 2026-12-06), stop
# zones, caps, touch and reduced motion; /, /about and a 404 have no trail at all.
# Needs a running dev server: CONTENT_DIR=tests/fixtures/index-content npm run dev -- -p 3102
# Env: BASE_URL (default http://localhost:3102), SHOTS_DIR (default results/e05/shots),
#      DEMO=1 also shoots the vengenceui demo for the AC-5 side-by-side (needs the internet).
# No -e: every check prints PASS/FAIL. Waits are on conditions, never fixed ms thresholds.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3102}"
SHOTS_DIR="${SHOTS_DIR:-results/e05/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e05-trail-$$)"
failed=0

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { ab eval "$1" 2>/dev/null | tail -1 | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
trap 'ab close >/dev/null 2>&1 || true' EXIT
mkdir -p "$SHOTS_DIR"

# open_design: load /design with the stage in view, wait until the trail is mounted (fine pointer + wide tier) or not.
open_design() { # open_design <expect: trail|none>
  ab open "$BASE_URL/design" >/dev/null 2>&1 || ab open "$BASE_URL/design" >/dev/null 2>&1
  ab wait --fn "!!document.querySelector('[data-trail-stage]')" >/dev/null 2>&1
  ev "(()=>{document.querySelector('[data-trail-stage]').scrollIntoView({block:'center',behavior:'instant'});return 1})()" >/dev/null
  ab wait --fn "(()=>{const r=document.querySelector('[data-trail-stage]').getBoundingClientRect();return r.top>=0&&r.bottom<=innerHeight})()" >/dev/null 2>&1
  if [ "$1" = trail ]; then ab wait --fn "!!document.querySelector('[data-trail-overlay]')" >/dev/null 2>&1; fi
}
# arm: count every sticker that appears from now on (spawned, most alive at once, tilts seen).
arm() {
  ev "(()=>{const t=window.__t={spawned:0,max:0,tilts:[],pos:[]};const o=document.querySelector('[data-trail-overlay]');if(!o)return 'no overlay';new MutationObserver((m)=>{for(const r of m)for(const n of r.addedNodes)if(n.nodeType===1&&n.matches('[data-trail-item]')){t.spawned++;t.tilts.push(getComputedStyle(n.querySelector('img')).rotate);t.pos.push([parseFloat(n.style.left),parseFloat(n.style.top)])}t.max=Math.max(t.max,o.querySelectorAll('[data-trail-item]').length)}).observe(o,{childList:true});return 'armed'})()" >/dev/null
}
spawned() { ev "window.__t.spawned"; }
# park: put the pointer on the stage caption (text), which drops the trail's anchor, so the next empty-area move starts fresh.
park() {
  local c
  c="$(ev "(()=>{const r=document.querySelector('[data-trail-caption]').getBoundingClientRect();return Math.round(r.left+20)+' '+Math.round(r.top+r.height/2)})()")"
  ab mouse move $c >/dev/null 2>&1
}
# sweep <x0> <y0> <x1> <y1> <ms>: park, jump to the start, then move in steps of about 21px (never a whole multiple of the
# 80px threshold, so float rounding in the pointer path cannot flip a spawn).
sweep() {
  local steps=$(( ($3 > $1 ? $3 - $1 : $1 - $3) / 21 + ($4 > $2 ? $4 - $2 : $2 - $4) / 21 ))
  park
  ab mouse move "$1" "$2" >/dev/null 2>&1
  ab mouse move "$3" "$4" --duration "$5" --steps "$steps" >/dev/null 2>&1
}
# rect_of <selector>: "left top right bottom" in whole px of the first match, or "none".
rect_of() { ev "(()=>{const e=document.querySelector('$1');if(!e)return 'none';const r=e.getBoundingClientRect();return [r.left,r.top,r.right,r.bottom].map(Math.round).join(' ')})()"; }
waitf() { ab wait --fn "$1" >/dev/null 2>&1; }
idle() { ab wait --fn "document.querySelectorAll('[data-trail-item]').length===0" >/dev/null 2>&1; }

# stage: "left top right bottom midY" of the empty stage box on /design.
stage() { local r; r="$(rect_of '[data-trail-stage]')"; set -- $r; echo "$1 $2 $3 $4 $(( ($2 + $4) / 2 ))"; }

ab open about:blank >/dev/null 2>&1
ab set viewport 1280 800 >/dev/null 2>&1
ab set media dark >/dev/null 2>&1

# #177 AC-2: no trail anywhere but /design. Each page: fine pointer, wide tier, long moves across empty space.
for path in / /about /writing/no-such-post; do
  ab open "$BASE_URL$path" >/dev/null 2>&1 || ab open "$BASE_URL$path" >/dev/null 2>&1
  ab wait --fn "!!document.querySelector('main h1')" >/dev/null 2>&1
  ab mouse move 380 700 >/dev/null 2>&1
  ab mouse move 1250 700 --duration 400 --steps 40 >/dev/null 2>&1
  ab mouse move 1250 120 --duration 300 --steps 30 >/dev/null 2>&1
  got="$(ev "document.querySelectorAll('[data-trail-overlay],[data-trail-item]').length+'|'+getComputedStyle(document.body).cursor")"
  check "#177 AC-2 $path: zero trail nodes after moving the pointer, normal cursor" "got $got" eq "$got" "0|auto"
done

open_design trail
check "mount: the trail overlay exists on /design at 1280 with a fine pointer" "" eq "$(ev "!!document.querySelector('[data-trail-overlay]')")" true
check "mount: no sticker at rest" "" eq "$(ev "document.querySelectorAll('[data-trail-item]').length")" 0
check "mount: overlay is aria-hidden, fixed, pointer-events none, below every layer" "" eq \
  "$(ev "(()=>{const o=document.querySelector('[data-trail-overlay]'),c=getComputedStyle(o);return [o.getAttribute('aria-hidden'),c.position,c.pointerEvents,c.zIndex<0].join(',')})()")" "true,fixed,none,true"
check "mount: the trail is not in the tab order" "" eq "$(ev "document.querySelector('[data-trail-overlay]').querySelectorAll('a,button,[tabindex]').length")" 0

# AC-1: 420px across the empty stage (steps of 21px) = 1 sticker per 80px, never more than 3 alive, tilt -10..10, not 0.
set -- $(stage); L=$1; Y=$5
arm
sweep $(( L + 40 )) "$Y" $(( L + 460 )) "$Y" 800
got="$(ev "JSON.stringify(window.__t)")"
# The anchor moves to where the sticker landed (as in the demo), so a pointer that overshoots 80px loses the overshoot:
# 420px gives 4 or 5, never 6, and no two stickers are closer than 80px.
check "AC-1: a 420px sweep adds 4 or 5 stickers (one per 80px of travel)" "got $got" test "$(spawned)" -ge 4 -a "$(spawned)" -le 5
check "AC-1: no two stickers closer than 80px" "got $got" eq \
  "$(ev "window.__t.pos.every((p,i)=>i===0||Math.hypot(p[0]-window.__t.pos[i-1][0],p[1]-window.__t.pos[i-1][1])>=80)")" true
check "AC-1: at most 3 alive at once" "got $got" eq "$(ev "window.__t.max<=3&&window.__t.max>=1")" true
check "AC-1: every tilt is in -10..10 and never 0" "got $got" eq \
  "$(ev "window.__t.tilts.length>0&&window.__t.tilts.every((d)=>{const v=parseFloat(d);return v>=-10&&v<=10&&v!==0})")" true
check "AC-1: stickers are decorative 96px cleaned files" "" eq \
  "$(ev "(()=>{const i=document.querySelector('[data-trail-item] img');return !i||(i.getAttribute('alt')==='' && i.width===96 && i.currentSrc.includes('/stickers/')&&!i.currentSrc.includes('/assets/'))})()")" true
check "Prägnanz: no shadow, no filter on a sticker" "" eq \
  "$(ev "(()=>{const i=document.querySelector('[data-trail-item] img');if(!i)return true;const c=getComputedStyle(i);return c.boxShadow==='none'&&c.filter==='none'})()")" true
# 400ms hold then a 400ms fade on the site curve, read from the running animation (timing, not a wall clock).
sweep $(( L + 40 )) $(( Y + 40 )) $(( L + 220 )) $(( Y + 40 )) 400
check "motion: one animation, 800ms, fully opaque from 400ms, gone at 800ms" "" eq \
  "$(ev "(()=>{const a=document.querySelector('[data-trail-item]')?.getAnimations()[0];if(!a)return 'no animation';const k=a.effect.getKeyframes(),t=a.effect.getTiming();const hold=k.find((f)=>Math.abs(f.computedOffset-0.5)<1e-6);return [t.duration,hold&&hold.opacity,k[k.length-1].opacity,k[0].easing.startsWith('cubic-bezier(0.23, 1, 0.32, 1)')].join(',')})()")" "800,1,0,true"
# Von Restorff: at rest there are none (waits on the condition; the animation itself ends at 800ms).
check "Von Restorff: with the pointer still, every sticker is gone" "" idle

# AC-2: pointer over the text, the headings and the rail adds nothing.
stop_zone() { # stop_zone <name> <selector>
  local r
  r="$(rect_of "$2")"
  if [ "$r" = none ]; then echo "FAIL AC-2 $1: $2 not on the page"; failed=1; return; fi
  set -- "$1" $r
  arm
  park
  ab mouse move $(( $2 + 6 )) $(( $3 + 6 )) >/dev/null 2>&1
  ab mouse move $(( $4 - 6 )) $(( $5 - 6 )) --duration 400 --steps 30 >/dev/null 2>&1
  check "AC-2 $1: a long move inside it adds no sticker" "got $(spawned)" eq "$(spawned)" 0
}
stop_zone "stage caption" "[data-trail-caption]"
stop_zone "rail" "[data-rail]"
stop_zone "a paragraph" "main p"
stop_zone "the h1" "main h1"
# Leaving text into empty space starts a fresh 80px count: 40px into the stage is not enough for a sticker.
set -- $(stage); L=$1; Y=$5
arm
park
ab mouse move $(( L + 40 )) "$Y" >/dev/null 2>&1
ab mouse move $(( L + 80 )) "$Y" --duration 100 --steps 2 >/dev/null 2>&1
check "AC-2: 40px of travel after leaving the text adds nothing" "got $(spawned)" eq "$(spawned)" 0

# Light theme: the same trail, stickers still paint below the text (screenshot mid-trail, then viewed by hand).
ab storage local set theme light >/dev/null 2>&1
open_design trail
set -- $(stage); L=$1; Y=$5
arm
sweep $(( L + 40 )) "$Y" $(( L + 400 )) $(( Y + 30 )) 300
ab screenshot "$SHOTS_DIR/trail-ours-1280-light.png" >/dev/null 2>&1
ab storage local clear >/dev/null 2>&1
open_design trail
set -- $(stage); L=$1; Y=$5
arm
ab batch "mouse move $(( L + 40 )) $Y" "mouse move $(( L + 400 )) $(( Y + 30 )) --duration 300 --steps 30" "screenshot $SHOTS_DIR/trail-ours-1280-mid.png" >/dev/null 2>&1
echo "INFO shots: $SHOTS_DIR/trail-ours-1280-mid.png, trail-ours-1280-light.png (look at both)"
idle

# Client navigation away from /design unmounts it: the rail's Writing link, then the index has no overlay.
ev "document.querySelector('[data-rail] [data-nav-link][href=\"/\"]').click()" >/dev/null
check "#177 client navigation /design -> /: the overlay is gone" "" waitf "location.pathname==='/'&&!document.querySelector('[data-trail-overlay]')"
open_design trail

# Resize: under the wide tier the trail is removed at once; back to wide it returns (live, no reload).
ab set viewport 1000 800 >/dev/null 2>&1
check "tier: at 1000px wide the overlay is gone" "" waitf "!document.querySelector('[data-trail-overlay]')"
ab set viewport 1280 800 >/dev/null 2>&1
check "tier: back at 1280 the overlay returns" "" waitf "!!document.querySelector('[data-trail-overlay]')"

# AC-3: reduced motion, switched live: zero nodes, no overlay, and moving adds nothing; switched back it returns.
set -- $(stage); L=$1; Y=$5
arm
sweep $(( L + 40 )) "$Y" $(( L + 440 )) "$Y" 300
ab set media dark reduced-motion >/dev/null 2>&1
check "AC-3 reduced motion (live): overlay removed, zero trail nodes" "" waitf "!document.querySelector('[data-trail-overlay]')&&document.querySelectorAll('[data-trail-item]').length===0"
park
ab mouse move $(( L + 40 )) "$Y" >/dev/null 2>&1
ab mouse move $(( L + 440 )) "$Y" --duration 400 --steps 20 >/dev/null 2>&1
check "AC-3 reduced motion: moving 400px adds no node" "" eq "$(ev "document.querySelectorAll('[data-trail-item],[data-trail-overlay]').length")" 0
open_design none
check "AC-3 reduced motion (hard load): no overlay" "" eq "$(ev "!!document.querySelector('[data-trail-overlay]')")" false
ab set media dark >/dev/null 2>&1
check "AC-3 reduced motion off (live): the overlay returns" "" waitf "!!document.querySelector('[data-trail-overlay]')"

# AC-5: the demo, for the side-by-side (optional, internet).
if [ "${DEMO:-}" = 1 ]; then
  ab set viewport 1440 900 >/dev/null 2>&1
  ab open https://www.vengenceui.com/components/image-trail >/dev/null 2>&1
  ab wait --load networkidle >/dev/null 2>&1
  ab batch "mouse move 520 700" "mouse move 1000 760 --duration 500 --steps 30" "screenshot $SHOTS_DIR/trail-demo-1440-mid.png" >/dev/null 2>&1
  echo "INFO demo shot: $SHOTS_DIR/trail-demo-1440-mid.png"
fi

# AC-3: touch emulation (iPhone 14: coarse pointer, no hover, 390px): zero trail nodes.
ab set device "iPhone 14" >/dev/null 2>&1
open_design none
got="$(ev "[matchMedia('(pointer: fine)').matches,matchMedia('(pointer: coarse)').matches].join(',')")"
check "AC-3 touch: the emulation is a coarse pointer" "got $got" eq "$got" "false,true"
check "AC-3 touch: no overlay and no trail node" "" eq "$(ev "document.querySelectorAll('[data-trail-item],[data-trail-overlay]').length")" 0
got="$(ev "document.documentElement.scrollWidth<=innerWidth")"
check "#177 AC-3 /design on a phone: no horizontal scroll" "got $got" eq "$got" true

[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
