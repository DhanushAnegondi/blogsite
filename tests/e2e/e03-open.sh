#!/usr/bin/env bash
# E03 palette dialog flow (#61): Ctrl+K on every route opens a modal dialog with the input focused (AC-1, also under
# reduced motion and touch emulation); "/" opens outside a field and types inside the input (AC-2); the rail, top-bar
# and menu-sheet Search controls open the same palette by click and tap (AC-3); Tab x10 stays inside, the page behind
# is inert (AC-4); Esc, the Esc chip and the scrim close it, focus returns to the opener, `data-palette` goes (AC-5);
# Ctrl+K over the open menu sheet leaves one overlay (AC-6); wheel over the backdrop does not scroll the page, the
# results box scrolls natively, Lenis is stopped, no sideways shift (AC-90, #142); the 400ms morph on the site curve
# and none under reduced motion; 44px targets and the focus ring in both themes; Back/Forward never reopen it (#155).
# AC-7 (first-load JS) is a build check: bash scratch/firstload.sh on a production build.
# Needs a dev server on the 4-series fixture:
#   CONTENT_DIR=tests/fixtures/shell-content npm run dev -- -p 3102
# Env: BASE_URL (default http://localhost:3102), SHOTS_DIR (default results/e03/shots).
# No -e: every check prints PASS/FAIL. Waits are conditions (dialog open/closed), never a fixed threshold.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3102}"
SHOTS_DIR="${SHOTS_DIR:-results/e03/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e03-open-$$)"
failed=0
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
# Git Bash rewrites a lone "/" (and "/ab") into a Windows path; keys and selectors go through untouched.
ab() { MSYS2_ARG_CONV_EXCL='*' agent-browser --session "$SESSION" "$@"; }
ev() { { printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <path> <width> <height> [media...]: a clean, hydrated page at a size
  local path="$1" w="$2" h="$3"
  shift 3
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$w" "$h" >/dev/null 2>&1
  ab set media "${THEME:-light}" "$@" >/dev/null 2>&1
  ab open "$BASE_URL$path" >/dev/null 2>&1 || ab open "$BASE_URL$path" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait --fn "document.querySelector('[data-theme-toggle]')!==null" >/dev/null 2>&1 # mounts at hydration, with the key listener
}
# Wait (up to 10s) until the dialog is open and the open run is over, or closed and gone.
until_open() { ev "const d=()=>document.querySelector('[data-palette-dialog]');for(let i=0;i<200;i++){const p=document.querySelector('[data-palette-panel]');if(d()?.open&&p&&p.getAnimations().length===0)return 'open';await new Promise(r=>setTimeout(r,50))}return 'timeout'"; }
until_closed() { ev "for(let i=0;i<200;i++){const d=document.querySelector('[data-palette-dialog]');if(!d||!d.open)return 'closed';await new Promise(r=>setTimeout(r,50))}return 'timeout'"; }
STATE="const d=document.querySelector('[data-palette-dialog]'),a=document.activeElement;return (d?.open??false)+'|'+(d?.matches(':modal')??false)+'|'+d?.getAttribute('aria-modal')+'|'+a.matches('[data-palette-input]')+'|'+(document.documentElement.dataset.palette??'none')"
OPEN_STATE="true|true|true|true|open"
focus_is() { ev "const a=document.activeElement;if(a.closest('[data-palette-dialog]'))return a.matches('[data-palette-input]')?'input':a.matches('[data-palette-esc]')?'esc':'palette:'+a.tagName;if(a.closest('[data-menu-sheet]'))return 'sheet:'+(a.getAttribute('aria-label')||a.textContent);if(a.closest('[data-rail]'))return 'rail:'+(a.getAttribute('aria-label')||a.textContent);if(a.closest('[data-top-bar]'))return 'bar:'+(a.getAttribute('aria-label')||a.textContent);return a.tagName"; }
closed_state() { ev "const d=document.querySelector('[data-palette-dialog]');return (d?.open??false)+'|'+(document.documentElement.dataset.palette??'none')+'|'+document.documentElement.style.overflow"; }
spacer() { ev "document.getElementById('fx-spacer')?.remove();const d=document.createElement('div');d.id='fx-spacer';d.style.height='4000px';document.querySelector('main').append(d);return 'ok'" >/dev/null; }

# --- AC-1: Ctrl+K on every route, input focused, modal (Jakob, Fitts) ------------------------------------------------------
for route in / /about /no-such-page /lab/qsl; do
  fresh "$route" 1280 800
  ab press Control+k >/dev/null 2>&1
  until_open >/dev/null
  got="$(ev "$STATE")"
  check "AC-1 Ctrl+K on $route opens a modal dialog (aria-modal) with the input focused and data-palette=open" "got $got" eq "$got" "$OPEN_STATE"
  ab press Escape >/dev/null 2>&1
  until_closed >/dev/null
done
ab screenshot "$SHOTS_DIR/open-closed-lab-1280.png" >/dev/null 2>&1

fresh / 1280 800 reduced-motion
ab press Control+k >/dev/null 2>&1
until_open >/dev/null
got="$(ev "$STATE")"
check "AC-1 reduced motion: Ctrl+K opens with the input focused" "got $got" eq "$got" "$OPEN_STATE"
got="$(ev "return getComputedStyle(document.querySelector('[data-palette-input]')).fontSize")"
check "#189 desktop: the palette input stays 14px from 768px up" "got $got" eq "$got" "14px"
ab press Escape >/dev/null 2>&1
got="$(closed_state)"
check "AC-1 reduced motion: Esc closes at once (no close run)" "got $got" eq "$got" "false|none|"

# --- Motion: the 400ms morph on the site curve; none under reduced motion (INV-3, INV-4) ----------------------------------
fresh / 1280 800
got="$(ev "document.querySelector('[data-rail] [data-search]').click();for(let i=0;i<200&&!document.querySelector('[data-palette-dialog]')?.open;i++)await new Promise(r=>setTimeout(r,10));const q=document.querySelector('[data-palette-panel]');const t=q.getAnimations().map((a)=>a.effect.getTiming());const c=document.querySelector('[data-palette-content]').getAnimations().map((a)=>a.effect.getTiming());return t.map((x)=>x.duration+' '+x.easing).join(',')+'|'+c.map((x)=>x.duration).join(',')")"
check "Motion: the panel morphs in 400ms on cubic-bezier(0.23, 1, 0.32, 1); its content fades in 180ms" "got $got" eq "$got" "400 cubic-bezier(0.23, 1, 0.32, 1)|180"
until_open >/dev/null
got="$(ev "const p=document.querySelector('[data-palette-panel]'),r=p.getBoundingClientRect();return getComputedStyle(p).transform+'|'+Math.round(r.width)+'|'+getComputedStyle(document.querySelector('[data-palette-content]')).opacity")"
check "Motion: the open run ends at rest (no transform), 560px wide, content opaque" "got $got" eq "$got" "none|560|1"
got="$(ev "const d=document.querySelector('[data-palette-dialog]');d.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true,cancelable:true}));const p=document.querySelector('[data-palette-panel]');for(let i=0;i<200&&p.getAnimations().length===0&&d.open;i++)await new Promise(r=>setTimeout(r,5));return p.getAnimations().map((a)=>a.effect.getTiming().duration).join(',')")"
check "Motion: the close runs back in 180ms" "got $got" eq "$got" "180"
until_closed >/dev/null
fresh / 1280 800 reduced-motion
got="$(ev "document.querySelector('[data-rail] [data-search]').click();for(let i=0;i<100&&!document.querySelector('[data-palette-dialog]')?.open;i++)await new Promise(r=>setTimeout(r,20));const p=document.querySelector('[data-palette-panel]');return p.getAnimations().length+'|'+getComputedStyle(p).transform+'|'+getComputedStyle(document.querySelector('[data-palette-content]')).opacity")"
check "Motion: reduced motion opens in the final state (no run, no transform, opaque)" "got $got" eq "$got" "0|none|1"

# --- AC-2: "/" outside a field opens; inside the input it types --------------------------------------------------------------
fresh / 1280 800
ab press / >/dev/null 2>&1
until_open >/dev/null
got="$(ev "$STATE")"
check "AC-2 '/' on the page opens the palette with the input focused" "got $got" eq "$got" "$OPEN_STATE"
ab keyboard type "/ab" >/dev/null 2>&1
got="$(ev "return document.querySelector('[data-palette-input]').value+'|'+document.querySelector('[data-palette-dialog]').open")"
check "AC-2 '/' inside the input types a slash and the palette stays open" "got $got" eq "$got" "/ab|true"
ab press Escape >/dev/null 2>&1
until_closed >/dev/null
ab press Control+k >/dev/null 2>&1
until_open >/dev/null
check "AC-2 a reopened palette starts with an empty query" "" eq "$(ev "return document.querySelector('[data-palette-input]').value+'|'")" "|"
ab press Escape >/dev/null 2>&1
until_closed >/dev/null

# --- AC-3 + AC-5: the rail Search (click), Esc, focus back on it --------------------------------------------------------------
fresh / 1280 800
ab click "[data-rail] [data-search]" >/dev/null 2>&1
until_open >/dev/null
got="$(ev "$STATE")"
check "AC-3 a click on the rail's Search opens the palette" "got $got" eq "$got" "$OPEN_STATE"
ab screenshot "$SHOTS_DIR/palette-open-1280.png" >/dev/null 2>&1
ab press Escape >/dev/null 2>&1
until_closed >/dev/null
got="$(closed_state)|$(focus_is)"
check "AC-5 Esc closes; data-palette removed; scroll unlocked; focus back on the rail's Search" "got $got" eq "$got" "false|none||rail:Search"
ab focus "[data-rail] nav a[href='/about']" >/dev/null 2>&1
ab press Control+k >/dev/null 2>&1
until_open >/dev/null
ab press Escape >/dev/null 2>&1
until_closed >/dev/null
check "AC-5 Ctrl+K from a focused rail link: Esc returns focus to that link" "got $(focus_is)" eq "$(focus_is)" "rail:About"
ab press Control+k >/dev/null 2>&1
until_open >/dev/null
ab click "[data-palette-esc]" >/dev/null 2>&1
until_closed >/dev/null
check "AC-5 the Esc chip closes it too, focus back on the link" "got $(closed_state)|$(focus_is)" eq "$(closed_state)|$(focus_is)" "false|none||rail:About"
ab press Control+k >/dev/null 2>&1
until_open >/dev/null
ab mouse move 640 760 >/dev/null 2>&1
ab mouse down left >/dev/null 2>&1
ab mouse up left >/dev/null 2>&1
until_closed >/dev/null
check "AC-5 a click on the scrim closes it, focus back on the link" "got $(closed_state)|$(focus_is)" eq "$(closed_state)|$(focus_is)" "false|none||rail:About"

# --- AC-4: Tab x10 stays inside; the page behind is inert; 44px; focus ring in both themes (INV-6, INV-7) ---------------------
for theme in light dark stored-light; do
  if [ "$theme" = stored-light ]; then # a hard load with a stored light choice under a dark OS (#135, #145)
    THEME=dark fresh / 1280 800
    ev "localStorage.setItem('theme','light');return 'ok'" >/dev/null
    ab reload >/dev/null 2>&1
    ab wait --fn "document.querySelector('[data-theme-toggle]')!==null" >/dev/null 2>&1
    want=light
  else
    THEME="$theme" fresh / 1280 800
    ev "localStorage.removeItem('theme');return 'ok'" >/dev/null
    want="$theme"
  fi
  got="$(ev "return document.documentElement.dataset.theme")"
  check "setup $theme: the page renders in the $want theme" "got $got" eq "$got" "$want"
  ab press Control+k >/dev/null 2>&1
  until_open >/dev/null
  bad=""
  for i in 1 2 3 4 5 6 7 8 9 10; do
    if [ $((i % 3)) -eq 0 ]; then ab press Shift+Tab >/dev/null 2>&1; else ab press Tab >/dev/null 2>&1; fi
    row="$(ev "const a=document.activeElement;const ring=a.matches('[data-palette-input]')?getComputedStyle(a.parentElement):getComputedStyle(a);return (a.closest('[data-palette-dialog]')!==null)+'|'+ring.outlineWidth+'|'+ring.outlineStyle+'|'+ring.outlineColor")"
    case "$row" in true\|2px\|solid\|*) ;; *) bad="$bad [$i:$row]" ;; esac
  done
  check "AC-4 $theme: 10 Tab/Shift+Tab presses stay in the palette, each with the 2px solid ring" "$bad" eq "$bad" ""
  got="$(ev "const ring=(el)=>getComputedStyle(el).outlineColor;const a=document.activeElement;const c=ring(a.matches('[data-palette-input]')?a.parentElement:a);const bg=getComputedStyle(document.querySelector('[data-palette-panel]')).backgroundColor;return c!==bg&&c!=='rgba(0, 0, 0, 0)'")"
  check "INV-7 $theme: the ring colour differs from the panel" "got $got" eq "$got" true
  got="$(ev "const n=document.querySelector('[data-rail] nav a').getBoundingClientRect();const hit=document.elementFromPoint(n.left+n.width/2,n.top+n.height/2);const e=document.querySelector('[data-palette-esc]').getBoundingClientRect(),i=document.querySelector('[data-palette-input]').getBoundingClientRect();return (hit?.closest('[data-palette-dialog]')!==null)+'|'+document.querySelector('[data-palette-dialog]').matches(':modal')+'|'+(e.width>=44&&e.height>=44)+'|'+(i.height>=44)")"
  check "AC-4 $theme: the page behind is covered and inert (modal); Esc chip and input are 44px" "got $got" eq "$got" "true|true|true|true"
  ab screenshot "$SHOTS_DIR/palette-focus-$theme-1280.png" >/dev/null 2>&1
  ev "localStorage.removeItem('theme');return 'ok'" >/dev/null
done

# --- AC-90: scroll lock; the results box scrolls; Lenis stopped; no sideways shift (#142) --------------------------------------
fresh / 1280 800
spacer
ab mouse move 640 400 >/dev/null 2>&1
ab mouse wheel 300 >/dev/null 2>&1
ev "for(let i=0;i<60&&Math.abs((window.__y??-1)-scrollY)>0.5;i++){window.__y=scrollY;await new Promise(r=>setTimeout(r,100))}return 'ok'" >/dev/null
before="$(ev "return document.documentElement.clientWidth+'|'+Math.round(document.querySelector('main').getBoundingClientRect().left)+'|'+Math.round(scrollY)")"
ab press Control+k >/dev/null 2>&1
until_open >/dev/null
got="$(ev "return document.documentElement.clientWidth+'|'+Math.round(document.querySelector('main').getBoundingClientRect().left)+'|'+Math.round(scrollY)")"
check "#142 opening does not shift the page sideways or move it (clientWidth|main left|scrollY)" "before $before, got $got" eq "$got" "$before"
got="$(ev "return document.documentElement.style.overflow+'|'+(window.__motion?.getLenis()?.isStopped??'no-lenis')+'|'+document.querySelector('[data-results]').hasAttribute('data-lenis-prevent')")"
check "AC-90 locked: html overflow hidden, Lenis stopped, the results box is data-lenis-prevent" "got $got" eq "$got" "hidden|true|true"
y0="$(ev "return Math.round(scrollY)")"
ab mouse move 640 700 >/dev/null 2>&1
ab mouse wheel 600 >/dev/null 2>&1
ev "await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));return 'ok'" >/dev/null
got="$(ev "return (document.elementFromPoint(640,700).closest('[data-palette-scrim]')!==null)+'|'+Math.round(scrollY)")"
check "AC-90 a wheel over the backdrop does not scroll the page" "got $got" eq "$got" "true|$y0"
# The index lands first (a non-empty status), so React does not re-render the list and move the cap after the injection.
ev "for(let i=0;i<200&&!document.querySelector('[data-palette-dialog] [role=status]')?.textContent;i++)await new Promise(r=>setTimeout(r,50));return 'ok'" >/dev/null
ev "const l=document.querySelector('[data-results] [role=listbox]');for(let i=0;i<20;i++){const o=document.createElement('div');o.setAttribute('role','option');o.textContent='Fixture row '+i;o.style.height='44px';l.append(o)}return 'ok'" >/dev/null
got="$(ev "const r=document.querySelector('[data-results]'),b=r.getBoundingClientRect(),o=[...r.querySelectorAll('[role=listbox] [role=option]')];return (o[7].getBoundingClientRect().bottom<=b.bottom+1)+'|'+(o[8].getBoundingClientRect().top>=b.bottom-1)+'|'+(r.scrollHeight>r.clientHeight)")"
check "AC-90 the results box shows 8 options fully visible and overflows with 20 more rows" "got $got" eq "$got" "true|true|true"
got="$(ev "const r=document.querySelector('[data-results]').getBoundingClientRect();return Math.round(r.left+r.width/2)+' '+Math.round(r.top+r.height/2)")"
ab mouse move ${got% *} ${got#* } >/dev/null 2>&1
ab mouse wheel 200 >/dev/null 2>&1
got="$(ev "const r=document.querySelector('[data-results]');for(let i=0;i<40&&r.scrollTop===0;i++)await new Promise(q=>setTimeout(q,50));return (r.scrollTop>0)+'|'+Math.round(scrollY)")"
check "AC-90 a wheel over the results box scrolls it natively, not the page" "got $got" eq "$got" "true|$y0"
ab press Escape >/dev/null 2>&1
until_closed >/dev/null
got="$(ev "return document.documentElement.style.overflow+'|'+(window.__motion?.getLenis()?.isStopped??'no-lenis')+'|'+document.documentElement.clientWidth+'|'+Math.round(document.querySelector('main').getBoundingClientRect().left)+'|'+Math.round(scrollY)")"
check "AC-90 Esc releases the lock (Lenis running), no shift, the page did not move" "got $got" eq "$got" "|false|${before%%|*}|$(echo "$before" | cut -d'|' -f2)|$y0"
check "AC-90 focus returns after the lock is released" "got $(focus_is)" eq "$(focus_is)" "BODY"

# --- AC-3 + AC-6 at 375: tap the top bar's Search; Ctrl+K over the sheet; the sheet's Search -------------------------------
ab open about:blank >/dev/null 2>&1
ab set device "iPhone 14" >/dev/null 2>&1
ab set media light >/dev/null 2>&1
ab open "$BASE_URL/" >/dev/null 2>&1
ab wait --load load >/dev/null 2>&1
ab wait --fn "document.querySelector('[data-theme-toggle]')!==null" >/dev/null 2>&1
ab tap "[data-top-bar] > div > [data-search]" >/dev/null 2>&1
until_open >/dev/null
got="$(ev "$STATE")"
check "AC-3 touch: a tap on the top bar's Search opens the palette with the input focused" "got $got" eq "$got" "$OPEN_STATE"
got="$(ev "const p=document.querySelector('[data-palette-panel]').getBoundingClientRect();return Math.round(p.left)+'|'+Math.round(innerWidth-p.right)+'|'+(document.documentElement.scrollWidth<=innerWidth)")"
check "Phone: the panel is full width with 16px gutters, never clipped" "got $got" eq "$got" "16|16|true"
got="$(ev "return getComputedStyle(document.querySelector('[data-palette-input]')).fontSize")"
check "#189 phone: the palette input is 16px at 375, so iOS does not zoom on focus" "got $got" eq "$got" "16px"
ab screenshot "$SHOTS_DIR/palette-open-375.png" >/dev/null 2>&1
# A one-hit query: the empty-query list (#62) fills a phone, and a tap lands on the scrim's centre, now under the panel.
ab fill "[data-palette-input]" idempotent >/dev/null 2>&1
ev "for(let i=0;i<200&&document.querySelector('[data-palette-dialog] [role=status]')?.textContent!=='1 result';i++)await new Promise(r=>setTimeout(r,50));return 'ok'" >/dev/null
ab tap "[data-palette-scrim]" >/dev/null 2>&1
until_closed >/dev/null
check "AC-5 touch: a tap on the scrim closes it, focus back on the top bar's Search" "got $(closed_state)|$(focus_is)" eq "$(closed_state)|$(focus_is)" "false|none||bar:Search"

fresh / 375 812
ab click "[data-menu-button]" >/dev/null 2>&1
ev "for(let i=0;i<40&&document.querySelector('[data-menu-button]').getAttribute('aria-expanded')!=='true';i++)await new Promise(r=>setTimeout(r,50));return 'ok'" >/dev/null
ab press Control+k >/dev/null 2>&1
until_open >/dev/null
got="$(ev "const s=document.querySelector('[data-menu-sheet]');return document.querySelector('[data-menu-button]').getAttribute('aria-expanded')+'|'+s.inert+'|'+[...document.querySelectorAll('[data-menu-sheet],[data-palette-dialog]')].filter((e)=>e.matches('[data-palette-dialog]')?e.open:e.dataset.open==='true').length")"
check "AC-6 Ctrl+K over the open menu sheet closes the sheet; one overlay shows" "got $got" eq "$got" "false|true|1"
got="$(ev "$STATE")"
check "AC-6 the palette is open with the input focused" "got $got" eq "$got" "$OPEN_STATE"
ab screenshot "$SHOTS_DIR/palette-over-sheet-375.png" >/dev/null 2>&1
ab press Escape >/dev/null 2>&1
until_closed >/dev/null
got="$(closed_state)|$(focus_is)"
check "AC-6 Esc: closed, unlocked, focus on Menu (the opener)" "got $got" eq "$got" "false|none||bar:Menu"
ab click "[data-menu-button]" >/dev/null 2>&1
ev "for(let i=0;i<40&&document.querySelector('[data-menu-button]').getAttribute('aria-expanded')!=='true';i++)await new Promise(r=>setTimeout(r,50));return 'ok'" >/dev/null
ab click "[data-menu-sheet] [data-search]" >/dev/null 2>&1
until_open >/dev/null
got="$(ev "return document.querySelector('[data-menu-button]').getAttribute('aria-expanded')")|$(ev "$STATE")"
check "AC-3 the menu sheet's Search closes the sheet and opens the palette" "got $got" eq "$got" "false|$OPEN_STATE"
ab press Escape >/dev/null 2>&1
until_closed >/dev/null
check "AC-5 the sheet's Search is gone (inert): focus falls back to the top bar's Search" "got $(focus_is)" eq "$(focus_is)" "bar:Search"

# --- #206: opening and closing from a Search control logs no console error (flushSync ran inside a React lifecycle) --------------
for pair in "375 812 [data-top-bar] top bar" "1280 800 [data-rail] rail"; do
  set -- $pair
  fresh / "$1" "$2"
  ab console --clear >/dev/null 2>&1
  ab click "$3 [data-search]" >/dev/null 2>&1
  until_open >/dev/null
  ab press Escape >/dev/null 2>&1
  until_closed >/dev/null
  errs="$(ab console 2>&1 | grep -c '\[error\]')"
  check "#206 $4 Search: open and Esc log no console error at $1" "got $errs error lines" eq "$errs" "0"
done

# --- #155: Back / Forward close it and never reopen it ---------------------------------------------------------------------
fresh / 1280 800
ab click "[data-rail] nav a[href='/about']" >/dev/null 2>&1
ab wait --fn "location.pathname==='/about'" >/dev/null 2>&1
ab wait --fn "document.querySelector('[data-theme-toggle]')!==null" >/dev/null 2>&1
ab press Control+k >/dev/null 2>&1
until_open >/dev/null
ab back >/dev/null 2>&1
ab wait --fn "location.pathname==='/'" >/dev/null 2>&1
until_closed >/dev/null
got="$(ev "return location.pathname")|$(closed_state)"
check "#155 Back with the palette open lands on / with it closed and the page unlocked" "got $got" eq "$got" "/|false|none|"
ab forward >/dev/null 2>&1
ab wait --fn "location.pathname==='/about'" >/dev/null 2>&1
ev "await new Promise(r=>setTimeout(r,300));return 'ok'" >/dev/null
got="$(ev "return location.pathname")|$(closed_state)"
check "#155 Forward to /about does not reopen it" "got $got" eq "$got" "/about|false|none|"
ab press Control+k >/dev/null 2>&1
until_open >/dev/null
check "#155 it still opens normally after Back/Forward" "got $(ev "$STATE")" eq "$(ev "$STATE")" "$OPEN_STATE"
ab press Escape >/dev/null 2>&1
until_closed >/dev/null

[ "$failed" -eq 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit "$failed"
