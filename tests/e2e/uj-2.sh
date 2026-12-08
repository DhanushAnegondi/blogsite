#!/usr/bin/env bash
# E08 UJ-2 (#100) "Learn one concept" at phone width, on the real articles (EXPERIENCE.md UJ-2 steps 1-6), run in four modes:
# touch (iPhone 14 device), mouse (375x812), keyboard only (375x812), reduced motion (375x812, mouse).
#   1 the top-bar search opens the palette: panel = viewport - 32 wide, the input has focus.
#   2 a one-typo word (letters 2 and 3 swapped) lists the ANCHOR heading first in the Headings group.
#   3 activating it lands ARTICLE#ANCHOR at --anchor-offset.
#   4 the section's concept term opens a pinned card: clear of the term's line (below, or flipped above), summary <= 3 lines,
#     with Read more.
#   5 Read more lands #MORE at --anchor-offset (that it also opens an inspect block was issue 215; MORE is a heading here).
#   6 the dock's "In this post" opens its list, the heading after MORE lands at --anchor-offset, the list is collapsed and
#     focus is back on "In this post". (The heading after ANCHOR is MORE itself, which step 5 already landed; the pick
#     must move the page, so step 6 takes the one after MORE.)
#   AC-2 (mouse): a nonsense query shows the zoom sticker, the exact line and the Actions group.
# Needs a PRODUCTION server on the real content:
#   npm run build && npx next start -p 3102
# Env: BASE_URL (default http://localhost:3103), SHOTS_DIR (default results/e08/shots; on Windows an absolute one is a drive
# path, D:/...: ab() turns off Git Bash path conversion), ARTICLE, WORD, ANCHOR (heading id), ANCHOR_TEXT (its title),
# CONCEPT, MORE (heading id), MODES (default "touch mouse keyboard reduced"). The viewport is the dialog's client width: a classic
# scrollbar at 375 emulation is held as padding while the palette is open (the page must not shift), a touch overlay one is 0. Defaults: the grain section of the atlas article; WORD is the one 5+ letter word of that heading
# that no other heading of /search-index.json holds (the ranker orders by index order inside a tier).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition with a limit, never a fixed delay.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3103}"
SHOTS_DIR="${SHOTS_DIR:-results/e08/shots}"
ARTICLE="${ARTICLE:-/writing/data-modeling-atlas}"
WORD="${WORD:-grain}"
ANCHOR="${ANCHOR:-grain-comes-first-so-every-table-says-what-one-row-means}"
ANCHOR_TEXT="${ANCHOR_TEXT:-Grain comes first, so every table says what one row means}"
CONCEPT="${CONCEPT:-grain}"
MORE="${MORE:-a-changed-dimension-gets-a-new-row}"
TYPO="${WORD:0:1}${WORD:2:1}${WORD:1:1}${WORD:3}"
NONSENSE=qqxzv
SESSION="$(agent-browser session id --scope worktree --prefix uj-2-$$)"
failed=0
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
# Git Bash rewrites a lone "/" into a Windows path; keys and selectors go through untouched.
ab() { MSYS2_ARG_CONV_EXCL='*' agent-browser --session "$SESSION" "$@"; }
ev() { { printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

blank() { # blank <width> <height> [media...]: about:blank at a size, before the page loads
  local w="$1" h="$2"
  shift 2
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$w" "$h" >/dev/null 2>&1
  ab set media light "$@" >/dev/null 2>&1
}
visit() { # visit <path>: open and wait for hydration (the theme toggle is a client control)
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait --fn "document.querySelector('[data-theme-toggle]')!==null" >/dev/null 2>&1
  # React puts __reactProps$ on a node it has hydrated (e02-uj1-partial.sh): a tap before it is a tap on dead markup.
  ab wait --fn "(()=>{const e=document.querySelector('[data-top-bar] [data-search]');return !!e&&Object.keys(e).some((k)=>k.startsWith('__reactProps\$'))})()" >/dev/null 2>&1
}
fresh() { # fresh <mode> <path>: a new page load in that mode
  case "$1" in
    touch) ab open about:blank >/dev/null 2>&1; ab set device "iPhone 14" >/dev/null 2>&1; ab set media light >/dev/null 2>&1 ;; # `set viewport` after it would drop the touch emulation
    reduced) blank 375 812 reduced-motion ;;
    *) blank 375 812 ;;
  esac
  visit "$2"
}
# act <mode> <selector>: the mode's own activation. keyboard: Tab to it, then Enter (the caller has already tabbed there).
act() {
  case "$1" in
    touch) ab tap "$2" >/dev/null 2>&1 ;;
    keyboard) ab press Enter >/dev/null 2>&1 ;;
    *) ab click "$2" >/dev/null 2>&1 ;;
  esac
}
focus_by() { # focus_by <selector>: Tab until the selector has focus (limit 150)
  for _ in $(seq 1 150); do
    ab press Tab >/dev/null 2>&1
    [ "$(ev "return !!document.activeElement&&document.activeElement.matches('$1')")" = true ] && return 0
  done
  return 1
}
# poll <js expression>: ok once it is truthy. Up to 3 polls of 20s (an eval that outlasts about 25s returns nothing): the router
# push of a heading hit took more than one on a loaded machine.
poll() {
  local got i
  for i in 1 2 3; do
    got="$(ev "for(let i=0;i<400;i++){if($1)return 'ok';await new Promise(r=>setTimeout(r,50))}return 'timeout'")"
    [ "$got" = ok ] && break
  done
  printf '%s' "$got"
}
OFFSET="parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--anchor-offset'))"
# landed <id>: the heading's top within 4px of --anchor-offset, and still there two frames later (a cancelled jump fails).
# Prints top-off or the reason.
landed() {
  ev "const off=$OFFSET;const at=()=>{const e=document.getElementById('$1');return e?e.getBoundingClientRect().top-off:NaN};for(let i=0;i<400;i++){if(Math.abs(at())<=4)break;await new Promise(r=>setTimeout(r,50))}await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const d=at();return Math.abs(d)<=4?'ok':'off by '+d+' (hash '+location.hash+')'"
}
until_open() { ev "for(let i=0;i<400;i++){const d=document.querySelector('[data-palette-dialog]'),p=document.querySelector('[data-palette-panel]');if(d?.open&&p&&p.getAnimations().length===0)return 'open';await new Promise(r=>setTimeout(r,50))}return 'timeout'"; }
# The top-bar search button opens the palette in the mode's own input.
open_palette() {
  case "$1" in
    keyboard) focus_by "[data-top-bar] [data-search]" && ab press Enter >/dev/null 2>&1 ;;
    touch) ab tap "[data-top-bar] > div > [data-search]" >/dev/null 2>&1 ;;
    *) ab click "[data-top-bar] > div > [data-search]" >/dev/null 2>&1 ;;
  esac
}
GROUP="(l)=>[...document.querySelectorAll('[data-results] [role=group]')].find(g=>document.getElementById(g.getAttribute('aria-labelledby'))?.textContent===l)"
# The first option of the Headings group, as its title (waits for the title the query should find, else what is there at the limit).
heading_first() {
  ev "const grp=$GROUP;let t='none';for(let i=0;i<400;i++){t=grp('Headings')?.querySelector('[role=option] [data-result-title]')?.textContent??'none';if(t===\`$ANCHOR_TEXT\`)break;await new Promise(r=>setTimeout(r,50))}return t"
}

# --- preflight: the server answers, the article and the index carry the section ------------------------------------------------------
if [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL$ARTICLE")" != 200 ]; then echo "FAIL preflight: $BASE_URL$ARTICLE is not 200. Build and start (header of this file)."; exit 1; fi
echo "PASS preflight: $BASE_URL$ARTICLE answers 200 (word '$WORD', typo '$TYPO', heading #$ANCHOR, concept $CONCEPT, more #$MORE)"

for mode in ${MODES:-touch mouse keyboard reduced}; do
  m="[$mode]"
  shot() { ab screenshot "$SHOTS_DIR/uj-2-$mode-$1.png" >/dev/null 2>&1; }

  # --- 1: the search button opens the palette -------------------------------------------------------------------------------------
  fresh "$mode" /
  open_palette "$mode"
  check "$m 1 the top-bar search opens the palette dialog" "" eq "$(until_open)" open
  got="$(ev "const r=document.querySelector('[data-palette-panel]').getBoundingClientRect(),w=document.querySelector('[data-palette-dialog]').clientWidth;return Math.abs(r.width-(w-32))<=1&&Math.abs(r.left-16)<=1?'ok':'panel '+r.width+' at '+r.left+' of '+w")"
  check "$m 1 the panel is the viewport minus 32 wide with a 16px left gutter" "got $got" eq "$got" ok
  check "$m 1 the input has focus" "" eq "$(ev "return document.activeElement===document.querySelector('[data-palette-input]')")" true
  shot 1

  # --- 2: the one-typo word lists the heading first ---------------------------------------------------------------------------------
  ab fill "[data-palette-input]" "$TYPO" >/dev/null 2>&1
  got="$(heading_first)"
  check "$m 2 '$TYPO' lists '$ANCHOR_TEXT' first in the Headings group" "got $got" eq "$got" "$ANCHOR_TEXT"
  shot 2
  if [ "$got" != "$ANCHOR_TEXT" ]; then echo "SKIP $m steps 3-6: the heading was not found"; continue; fi

  # --- 3: it lands the heading ------------------------------------------------------------------------------------------------------
  ev "const g=($GROUP)('Headings');g.querySelector('[role=option]').setAttribute('data-uj2-pick','');return 'tagged'" >/dev/null
  case "$mode" in
    keyboard)
      n="$(ev "const o=[...document.querySelectorAll('[data-results] [role=listbox] [role=option]')];return o.findIndex(x=>x.hasAttribute('data-uj2-pick'))-o.findIndex(x=>x.getAttribute('aria-selected')==='true')")"
      for _ in $(seq 1 "${n:-0}"); do ab press ArrowDown >/dev/null 2>&1; done
      ab press Enter >/dev/null 2>&1
      ;;
    *) act "$mode" "[data-uj2-pick]" ;;
  esac
  poll "location.pathname==='$ARTICLE'&&location.hash==='#$ANCHOR'&&!!document.getElementById('$ANCHOR')" >/dev/null
  got="$(ev "return location.pathname+location.hash")"
  check "$m 3 the result opens $ARTICLE#$ANCHOR" "got $got" eq "$got" "$ARTICLE#$ANCHOR"
  got="$(landed "$ANCHOR")"
  check "$m 3 the heading's top is at --anchor-offset" "got $got" eq "$got" ok
  shot 3

  # --- 4: the concept term pins its card --------------------------------------------------------------------------------------------
  got="$(ev "const hs=[...document.querySelectorAll('main h2[id], main h3[id]')],i=hs.findIndex(h=>h.id==='$ANCHOR'),a=hs[i],b=hs[i+1];if(!a)return 'no heading';const t=[...document.querySelectorAll('button[data-concept=\"$CONCEPT\"]')].find(x=>(a.compareDocumentPosition(x)&4)&&(!b||(b.compareDocumentPosition(x)&2)));if(!t)return 'no term in the section';t.setAttribute('data-uj2-term','');return 'tagged'")"
  check "$m 4 the section holds a $CONCEPT term" "got $got" eq "$got" tagged
  if [ "$mode" != keyboard ]; then # bring the term into the middle of the screen (positions the pointer; not a reader step)
    ev "const e=document.querySelector('[data-uj2-term]'),t=e.getBoundingClientRect().top;if(t<120||t>innerHeight-320)window.scrollTo(0,scrollY+t-300);for(let i=0;i<100;i++){const q=e.getBoundingClientRect().top;if(q>=100&&q<=innerHeight-300)break;await new Promise(r=>setTimeout(r,50))}return 'ok'" >/dev/null
  else
    focus_by "[data-uj2-term]"
  fi
  [ "$mode" != keyboard ] && act "$mode" "[data-uj2-term]"
  got="$(poll "document.querySelector('[data-uj2-term]').getAttribute('aria-expanded')==='true'&&!!document.querySelector('[data-concept-card]')&&getComputedStyle(document.querySelector('[data-concept-card]')).opacity==='1'")"
  check "$m 4 the term opens its pinned card" "got $got" eq "$got" ok
  got="$(ev "const c=document.querySelector('[data-concept-card]'),b=document.querySelector('[data-uj2-term]');if(!c)return 'no card';const r=c.getBoundingClientRect(),L=[...b.getClientRects()];const clear=L.every(l=>r.bottom<=l.top+1||r.top>=l.bottom-1);const side=r.top>=Math.max(...L.map(l=>l.bottom))-1?'below':'above';const sum=c.querySelector('[data-concept-summary]').getBoundingClientRect().height<=66;const more=[...c.querySelectorAll('a')].some(a=>a.textContent.trim()==='Read more');const inside=r.left>=0&&r.right<=innerWidth&&r.top>=0&&r.bottom<=innerHeight;return [clear,sum,more,inside].join('|')+' '+side")"
  check "$m 4 the card is clear of the term's line, in view, its summary within 3 lines, with Read more" "got $got" eq "${got% *}" "true|true|true|true"
  echo "     $m 4 card side: ${got#* }"
  shot 4

  # --- 5: Read more lands its target ------------------------------------------------------------------------------------------------
  [ "$mode" = keyboard ] && { focus_by "[data-concept-card] a"; }
  act "$mode" "[data-concept-card] a"
  poll "location.hash==='#$MORE'" >/dev/null
  got="$(ev "return location.hash")"
  check "$m 5 Read more puts #$MORE in the URL" "got $got" eq "$got" "#$MORE"
  got="$(landed "$MORE")"
  check "$m 5 the target's top is at --anchor-offset" "got $got" eq "$got" ok
  shot 5

  # --- 6: the dock's list, the next heading ---------------------------------------------------------------------------------------------
  TRIG='[data-dock] button[aria-label="In this post"]'
  got="$(poll "!!document.querySelector('[data-dock]')&&document.querySelector('[data-dock]').getClientRects().length>0")"
  check "$m 6 the dock is on screen" "got $got" eq "$got" ok
  [ "$mode" = keyboard ] && focus_by "$TRIG"
  act "$mode" "$TRIG"
  got="$(poll "document.querySelector('$TRIG').getAttribute('aria-expanded')==='true'&&(()=>{const h=document.querySelector('[data-dock-panel]').getBoundingClientRect().height,s=window.__ph;window.__ph=h;return h>50&&s!==undefined&&Math.abs(h-s)<0.01})()")"
  check "$m 6 In this post opens the list" "got $got" eq "$got" ok
  NEXT="$(ev "const a=[...document.querySelectorAll('[data-dock] [data-dock-list] a')],i=a.findIndex(x=>x.dataset.id==='$MORE');return i>=0&&a[i+1]?a[i+1].dataset.id:'none'")"
  check "$m 6 the list names a heading after #$MORE" "got $NEXT" test "$NEXT" != none
  shot 6
  PICK="[data-dock] [data-dock-list] a[data-id=\"$NEXT\"]"
  [ "$mode" = keyboard ] && focus_by "$PICK"
  act "$mode" "$PICK"
  got="$(landed "$NEXT")"
  check "$m 6 the next heading lands at --anchor-offset" "got $got" eq "$got" ok
  got="$(ev "const t=document.querySelector('$TRIG');for(let i=0;i<100;i++){if(t.getAttribute('aria-expanded')==='false'&&document.querySelector('[data-dock-panel]').getBoundingClientRect().height<1)break;await new Promise(r=>setTimeout(r,50))}return t.getAttribute('aria-expanded')+'|'+(document.activeElement===t)")"
  check "$m 6 the list is collapsed and focus is back on In this post" "got $got" eq "$got" "false|true"

  # --- AC-2 (mouse): a nonsense query -------------------------------------------------------------------------------------------------
  if [ "$mode" = mouse ]; then
    fresh mouse /
    open_palette mouse
    until_open >/dev/null
    ab fill "[data-palette-input]" "$NONSENSE" >/dev/null 2>&1
    got="$(ev "const want=\`Nothing matches \"$NONSENSE\". Try a series name or one word from a title.\`;let e;for(let i=0;i<400;i++){e=document.querySelector('[data-results] [data-empty=search]');if(e?.querySelector('p')?.textContent===want)break;await new Promise(r=>setTimeout(r,50))}const g=($GROUP)('Actions');return !!e+'|'+(e?.querySelector('img')?.getAttribute('src')?.includes('/stickers/zoom')??false)+'|'+(e?.querySelector('p')?.textContent===want)+'|'+!!g+'|'+(g?.querySelectorAll('[role=option]').length??0)")"
    check "AC-2 '$NONSENSE': the empty state with the zoom sticker and the line, the Actions group still listed" "got $got" eq "$got" "true|true|true|true|1"
    shot ac2
  fi
done

[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
