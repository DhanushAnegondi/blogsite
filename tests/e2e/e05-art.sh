#!/usr/bin/env bash
# E05 art components flow (#34): /lab/art empty states (search, series, thread), covers and sticker sizes.
# Needs a running dev server: npm run dev -- -p 3102
# Env: BASE_URL (default http://localhost:3102), SHOTS_DIR (default results/e05/shots),
#      INDEX_ROW (optional: selector of an index row to hover on /, see below),
#      PROD_URL (optional: a running `next start` with no ENABLE_E2E_ROUTES; /lab/art must answer 404 there).
# No -e: every check prints PASS/FAIL. Waits are on conditions (an image decoded, a selector), never ms.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3102}"
SHOTS_DIR="${SHOTS_DIR:-results/e05/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e05-art)"
failed=0

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { ab eval "$1" 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
le() { awk -v v="${1:-x}" -v m="$2" 'BEGIN{exit !(v!="x" && v+0<=m+0)}'; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

# open_state <state>: the first navigation after a compile can abort; retry once, then wait until every image decoded.
open_state() {
  ab open "$BASE_URL/lab/art?state=$1" >/dev/null 2>&1 || ab open "$BASE_URL/lab/art?state=$1" >/dev/null 2>&1
  ab wait --fn "document.querySelector('[data-lab=\"$1\"]') && [...document.images].every((i) => i.complete)" >/dev/null 2>&1
}
set_theme() { ab storage local set theme "$1" >/dev/null 2>&1; }
mkdir -p "$SHOTS_DIR"

ab open about:blank >/dev/null 2>&1
ab set viewport 1280 800 >/dev/null 2>&1
ab set media light >/dev/null 2>&1
open_state search || { echo "FAIL open $BASE_URL/lab/art: no lab section"; exit 1; }
ab storage local clear >/dev/null 2>&1

# AC-3 + Von Restorff + proximity: each state shows one decoded 120px sticker and its one line, text within 8px.
check_empty() { # check_empty <state> <sticker> <line>
  local state="$1" sticker="$2" line="$3" got
  open_state "$state"
  got="$(ev "(()=>{const s=document.querySelector('[data-lab=\"$state\"]');const i=s.querySelectorAll('img');return [i.length,i[0].alt===''&&i[0].getAttribute('alt')!==null,i[0].currentSrc.includes('/stickers/$sticker-120@'),i[0].naturalWidth>0,i[0].offsetWidth+'x'+i[0].offsetHeight].join(',')})()")"
  check "AC-3 $state: one decorative decoded $sticker sticker at 120x120" "got $got" eq "$got" "1,true,true,true,120x120"
  got="$(ev "(()=>{const s=document.querySelector('[data-lab=\"$state\"]');return s.querySelector('p').textContent===$(printf '%s' "$line" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>process.stdout.write(JSON.stringify(s)))")&&s.querySelectorAll('p').length===1})()")"
  check "AC-3 $state: the one line from EXPERIENCE.md" "got $got" eq "$got" true
  got="$(ev "(()=>{const s=document.querySelector('[data-lab=\"$state\"]'),i=s.querySelector('img'),p=s.querySelector('p');return Math.round(p.getBoundingClientRect().left-(i.offsetLeft+i.offsetWidth))})()")"
  check "proximity $state: text sits <= 8px from the sticker" "got $got" le "$got" 8
  got="$(ev "(()=>{const s=document.querySelector('[data-lab=\"$state\"] img');const c=getComputedStyle(s);return [c.rotate,c.boxShadow,c.filter].join('|')})()")"
  check "Prägnanz $state: tilted, no shadow, no filter" "got $got" eq "$got" "-6deg|none|none"
  got="$(ev "document.querySelectorAll('img').length")"
  check "Von Restorff $state: one sticker on the view at rest" "got $got" eq "$got" 1
}
check_empty search zoom 'Nothing matches "spectral gaps". Try a series name or one word from a title.'
check_empty series bloom 'Nothing published here yet. 3 planned.'
check_empty thread hello 'Nothing logged yet. Write what you want to change.'

# Covers: the four boxes keep their size, the image keeps width and height, and nothing shifts while images load.
open_state covers
got="$(ev "[...document.querySelectorAll('[data-cover-variant]')].map((v)=>{const b=v.firstElementChild.getBoundingClientRect(),i=v.querySelector('img');return v.dataset.coverVariant+':'+Math.round(b.width)+'x'+Math.round(b.height)+':'+i.getAttribute('width')+'x'+i.getAttribute('height')+':'+(i.getAttribute('loading')||'eager')}).join(' ')")"
check "AC-1 covers: fixed boxes, img width/height, lazy except the priority one" "got $got" eq "$got" "preview:280x350:280x350:eager header:180x225:180x225:lazy phone:96x120:96x120:lazy folder:160x200:160x200:lazy"
got="$(ev "(()=>{const b=document.querySelector('[data-cover-variant=preview] > div');const c=getComputedStyle(b);return [c.borderTopLeftRadius,c.overflow,b.getAttribute('role'),b.getAttribute('aria-label')].join('|')})()")"
check "covers: 4px corners, labelled box" "got $got" eq "$got" "4px|hidden|img|Cover for A lab cover"
# A missing cover file leaves a plain gray card: the broken img paints its absolute ::after over the broken-image icon.
# (That a loaded cover is not hidden by it is read off the screenshot i34-covers: the sticker-backed cover shows its art.)
got="$(ev "(()=>{const ok=document.querySelector('[data-cover-loaded] img');const bad=document.querySelector('[data-cover-variant=preview] img');const a=getComputedStyle(bad,'::after');return [ok.naturalWidth>0,bad.naturalWidth===0,a.position,a.backgroundColor!=='rgba(0, 0, 0, 0)'].join(',')})()")"
check "covers: a loaded image decodes; a missing one has its gray ::after" "got $got" eq "$got" "true,true,absolute,true"
ab screenshot "$SHOTS_DIR/i34-covers-1280.png" >/dev/null 2>&1
for vp in "1280 800" "375 812"; do
  ab set viewport $vp >/dev/null 2>&1
  ab open about:blank >/dev/null 2>&1
  ab open "$BASE_URL/lab/art?state=covers" >/dev/null 2>&1
  ab wait --fn "document.querySelector('[data-lab=covers]') && [...document.images].every((i) => i.complete)" >/dev/null 2>&1
  got="$(ev "new Promise((r)=>{let cls=0;new PerformanceObserver((l)=>{for(const e of l.getEntries())if(!e.hadRecentInput)cls+=e.value}).observe({type:'layout-shift',buffered:true});requestAnimationFrame(()=>requestAnimationFrame(()=>r(cls.toFixed(4))))})")"
  check "OKR-2 covers ${vp% *}px: layout shift 0" "got $got" eq "$got" 0.0000
done
ab set viewport 1280 800 >/dev/null 2>&1

# Sticker sizes: every size loads at its fixed pixel size with a fixed non-zero tilt from -10 to 10.
open_state sizes
got="$(ev "[...document.querySelectorAll('[data-lab=sizes] img')].map((i)=>i.offsetWidth+'@'+parseFloat(getComputedStyle(i).rotate)+'@'+(i.naturalWidth>0)).join(' ')")"
check "AC-2 sizes: 7 decoded stickers at their size with their tilt" "got $got" eq "$got" "56@8@true 64@-7@true 72@9@true 96@-8@true 120@-6@true 160@5@true 280@-4@true"

# The preview pane on / (needs the dev server on fixtures: CONTENT_DIR=tests/fixtures/index-content): the real cover in its
# 280x350 box with no layout shift, and the corner sticker at 72px with its own 9deg tilt (not rotated twice).
if [ -n "${INDEX_ROW:-}" ]; then
  ab open about:blank >/dev/null 2>&1
  ab open "$BASE_URL/" >/dev/null 2>&1 || ab open "$BASE_URL/" >/dev/null 2>&1
  ab wait "[data-index-row]" >/dev/null 2>&1
  ab hover "$INDEX_ROW" >/dev/null 2>&1
  ab wait --fn "document.querySelector('[data-preview-sticker] img')?.complete" >/dev/null 2>&1
  got="$(ev "(()=>{const c=document.querySelector('[data-preview-cover] > div'),i=document.querySelector('[data-preview-sticker] img');return [c.offsetWidth+'x'+c.offsetHeight,c.getAttribute('role'),i.offsetWidth+'x'+i.offsetHeight,getComputedStyle(i).rotate,i.getAttribute('alt')===''].join(',')})()")"
  check "index preview: cover 280x350 labelled, sticker 72x72 at 9deg, decorative" "got $got" eq "$got" "280x350,img,72x72,9deg,true"
  got="$(ev "new Promise((r)=>{let cls=0;new PerformanceObserver((l)=>{for(const e of l.getEntries())if(!e.hadRecentInput)cls+=e.value}).observe({type:'layout-shift',buffered:true});requestAnimationFrame(()=>requestAnimationFrame(()=>r(cls.toFixed(4))))})")"
  check "index preview: layout shift 0" "got $got" eq "$got" 0.0000
  ab screenshot "$SHOTS_DIR/i34-index-preview-1280.png" >/dev/null 2>&1
else
  echo "SKIP index preview (set INDEX_ROW=[data-index-row=batch-loads] with the dev server on tests/fixtures/index-content)"
fi

# Screenshots in both themes at 1280 and 375 (every one is viewed by the worker).
for vp in "1280 800" "375 812"; do
  ab set viewport $vp >/dev/null 2>&1
  for theme in light dark; do
    set_theme $theme
    for state in search series thread; do
      open_state $state
      ab screenshot "$SHOTS_DIR/i34-art-$state-$theme-${vp% *}.png" >/dev/null 2>&1
      check "screenshot $state $theme ${vp% *}" "" [ -s "$SHOTS_DIR/i34-art-$state-$theme-${vp% *}.png" ]
    done
    got="$(ev "document.documentElement.scrollWidth<=innerWidth")"
    check "no horizontal scroll $theme ${vp% *}" "got $got" eq "$got" true
  done
done
ab storage local clear >/dev/null 2>&1

# AC-4: a production start without ENABLE_E2E_ROUTES answers 404.
if [ -n "${PROD_URL:-}" ]; then
  code="$(curl -s -o /dev/null -w '%{http_code}' "$PROD_URL/lab/art")"
  check "AC-4 /lab/art is 404 under next start" "got $code" eq "$code" 404
else
  echo "SKIP AC-4 (set PROD_URL to a running next start)"
fi
exit "$failed"
