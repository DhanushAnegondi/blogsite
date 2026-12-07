#!/usr/bin/env bash
# E01 top bar and menu sheet flow (#26, #150): the 56px bar at 375 (wordmark left, Menu then Search right, 44px, scrolls
# away), Search without its key hint, the sheet (description, nav, theme, aria-expanded), Esc and a second Menu press
# close it and focus returns to Menu, Tab stays inside the bar and the sheet, the page behind is inert and locked while
# its own box scrolls, opening the palette closes it, a link or the scrim closes it, widening past 768px closes it,
# Search is the sheet's last control (#156), the sheet never reopens on Back/Forward (#155), no horizontal scroll at 320,
# reduced motion, screenshots.
# Needs a dev server on the 4-series fixture:
#   CONTENT_DIR=tests/fixtures/shell-content npm run dev -- -p 3101
# Env: BASE_URL (default http://localhost:3101), SHOTS_DIR (default results/e01/shots).
# No -e: every check prints PASS/FAIL. AC-5 is checked through the Search button and through Ctrl K (the palette, E03):
# either one closes the sheet and opens the palette, and Esc closes the palette again (#156, #188).
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e01/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e01-topbar-$$)"
failed=0
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { { printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <path> <width> <height> [media...]: a clean page at a size (the first navigation after a compile can abort)
  local path="$1" w="$2" h="$3"
  shift 3
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$w" "$h" >/dev/null 2>&1
  ab set media light "$@" >/dev/null 2>&1
  ab open "$BASE_URL$path" >/dev/null 2>&1 || ab open "$BASE_URL$path" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait "[data-menu-button]" >/dev/null 2>&1
  ab wait "[data-menu-sheet] [data-theme-toggle]" >/dev/null 2>&1 # the toggle mounts after hydration
}
settle() { ev "await new Promise(r=>setTimeout(r,${1:-450}));return 'ok'" >/dev/null; }
SCROLLFIT="return document.documentElement.scrollWidth<=window.innerWidth"
expanded() { ev "return document.querySelector('[data-menu-button]').getAttribute('aria-expanded')"; }
focus_is() { ev "const a=document.activeElement;return a.closest('[data-menu-sheet]')?(a.matches('[data-theme-toggle]')?'theme':a.matches('[data-search]')?'sheet-search':'sheet:'+a.textContent):a.matches('[data-menu-button]')?'menu':a.matches('[data-search]')?'search':a.matches('[data-wordmark]')?'wordmark':a.tagName"; }
open_menu() { ab click "[data-menu-button]" >/dev/null 2>&1; settle; }
# The palette (E03) is a modal dialog: wait on its open state (palette_wait true|false), never a fixed pause.
palette_wait() { ev "for(let i=0;i<200;i++){if((document.querySelector('[data-palette-dialog]')?.open??false)===$1)return 'ok';await new Promise(r=>setTimeout(r,50))}return 'timeout'" >/dev/null; }
# sheet expanded | dialog open | html data-palette | html overflow | page inert
palette_state() { ev "const d=document.querySelector('[data-palette-dialog]');return document.querySelector('[data-menu-button]').getAttribute('aria-expanded')+'|'+(d?.open??false)+'|'+(document.documentElement.dataset.palette??'none')+'|'+document.documentElement.style.overflow+'|'+document.querySelector('[data-page]').inert"; }
spacer() { ev "document.getElementById('fx-spacer')?.remove();const d=document.createElement('div');d.id='fx-spacer';d.style.height='4000px';document.body.append(d);return 'ok'" >/dev/null; }

# --- AC-1: the bar at 375 (and #150, Selective attention, Fitts) --------------------------------------------------
fresh / 375 812
got="$(ev "const t=document.querySelector('[data-top-bar]'),r=document.querySelector('[data-rail]');return getComputedStyle(r).display+'|'+t.getBoundingClientRect().height+'|'+t.tagName")"
check "AC-1 rail is gone, the bar is a 56px header" "got $got" eq "$got" "none|56|HEADER"
got="$(ev "const q=(s)=>document.querySelector('[data-top-bar] '+s).getBoundingClientRect();const w=q('[data-wordmark]'),m=q('[data-menu-button]'),s=q('[data-search]');const k=document.querySelector('[data-top-bar] [data-mark]').getBoundingClientRect();return (w.right<=m.left)+'|'+(m.right<=s.left)+'|'+(s.right<=innerWidth-20+1)+'|'+(Math.round(k.left)===20)")"
check "issue 177 AC-1 mark left on the 20px gutter, Menu then Search right, inside the gutters" "got $got" eq "$got" "true|true|true|true"
got="$(ev "const t=document.querySelector('[data-top-bar]');const kids=[...t.querySelectorAll(':scope > a, :scope > div:not([data-menu-sheet]) > *')].map((e)=>e.matches('[data-search]')?'search':e.matches('[data-menu-button]')?'menu':e.matches('[data-wordmark]')?'wordmark':'?');return kids.join(',')")"
check "Serial position: Search is the last control in the bar" "got $got" eq "$got" "wordmark,menu,search"
got="$(ev "const h=(s)=>document.querySelector('[data-top-bar] '+s).getBoundingClientRect().height;const m=document.querySelector('[data-menu-button]');return (h('[data-wordmark]')>=44)+'|'+(h('[data-menu-button]')>=44)+'|'+(h('[data-search]')>=44)+'|'+m.getAttribute('aria-label')+'|'+m.textContent.trim()+'|'+m.getAttribute('aria-expanded')+'|'+m.getAttribute('aria-controls')")"
check "Fitts: wordmark, Menu and Search are 44px; Menu is named, collapsed and controls the sheet" "got $got" eq "$got" "true|true|true|Menu|Menu|false|menu-sheet"
got="$(ev "const k=document.querySelector('[data-top-bar] [data-search] [data-key-hint]');return (k?getComputedStyle(k).display:'none')+'|'+document.querySelector('[data-top-bar] [data-search]').getAttribute('aria-label')")"
check "#150 the Search button hides its key hint under 768px and keeps its name" "got $got" eq "$got" "none|Search"
spacer
ab scroll down 300 >/dev/null 2>&1
settle 700
got="$(ev "const t=document.querySelector('[data-top-bar]');const fixed=[...document.querySelectorAll('body *')].filter((e)=>{const s=getComputedStyle(e);return s.position==='fixed'&&s.visibility!=='hidden'&&e.getBoundingClientRect().width>=innerWidth});return getComputedStyle(t).position+'|'+(t.getBoundingClientRect().bottom<=0)+'|'+fixed.length")"
check "Selective attention: the bar scrolls away; nothing visible is fixed at full width" "got $got" eq "$got" "static|true|0"
ab screenshot "$SHOTS_DIR/topbar-375.png" >/dev/null 2>&1

# --- AC-2: Menu opens the sheet; the page behind is inert -----------------------------------------------------------
fresh / 375 812
open_menu
got="$(ev "const s=document.querySelector('[data-menu-sheet]'),p=s.querySelector('[data-menu-panel]');const links=[...s.querySelectorAll('nav [data-nav-link]')];return document.querySelector('[data-menu-button]').getAttribute('aria-expanded')+'|'+getComputedStyle(s).visibility+'|'+s.inert+'|'+s.querySelector('[data-menu-description]').textContent.length+'|'+links.length+'|'+links.map((a)=>a.textContent).join(',')+'|'+links.every((a)=>a.getBoundingClientRect().height>=44)+'|'+(s.querySelector('[data-theme-toggle]').getBoundingClientRect().height>=44)")"
check "AC-2 the sheet opens: aria-expanded true, description, the 6 nav links at 44px, theme control" "got $got" eq "$got" "true|visible|false|72|6|Writing,Data Modeling Atlas,Papers,Pipelines,Streaming platform,About|true|true"
got="$(ev "const s=document.querySelector('[data-menu-sheet]'),p=s.querySelector('[data-menu-panel]').getBoundingClientRect(),b=document.querySelector('[data-top-bar]').getBoundingClientRect();const cs=getComputedStyle(s.querySelector('[data-menu-panel]'));return Math.round(p.top)+'|'+Math.round(b.bottom)+'|'+(Math.round(p.width)===Math.round(b.width))+'|'+cs.borderBottomWidth+'|'+(document.querySelector('[data-page]').inert)")"
check "AC-2 the sheet sits under the bar, as wide as the bar, hairline; the page behind is inert" "got $got" eq "$got" "56|56|true|1px|true"
got="$(ev "const a=document.querySelector('[data-menu-sheet] [data-nav-link][aria-current]');return a?a.textContent:'none'")"
check "AC-2 the sheet marks the current route like the rail" "got $got" eq "$got" "Writing"
ab screenshot "$SHOTS_DIR/topbar-menu-375.png" >/dev/null 2>&1

# --- AC-3: Esc, a second Menu press, focus return; the trap ------------------------------------------------------------
ab press Tab >/dev/null 2>&1; ab press Tab >/dev/null 2>&1
check "Input parity: Tab from Menu reaches Search, then the sheet's first link" "got $(focus_is)" eq "$(focus_is)" "sheet:Writing"
ab press Escape >/dev/null 2>&1
settle
got="$(ev "return document.querySelector('[data-menu-button]').getAttribute('aria-expanded')+'|'+getComputedStyle(document.querySelector('[data-menu-sheet]')).visibility+'|'+document.querySelector('[data-menu-sheet]').inert+'|'+document.querySelector('[data-page]').inert")"
check "AC-3 Esc closes the sheet (hidden, inert; the page is live again)" "got $got" eq "$got" "false|hidden|true|false"
check "AC-3 focus returns to Menu after Esc (Jakob)" "got $(focus_is)" eq "$(focus_is)" menu
open_menu
check "AC-3 a second Menu press: first opens" "" eq "$(expanded)" true
ab click "[data-menu-button]" >/dev/null 2>&1
settle
check "AC-3 a second Menu press closes the sheet" "" eq "$(expanded)" false
check "AC-3 focus is on Menu after the second press" "got $(focus_is)" eq "$(focus_is)" menu
open_menu
ab press Shift+Tab >/dev/null 2>&1; ab press Shift+Tab >/dev/null 2>&1
check "Focus trap: Shift+Tab from the wordmark wraps to the last control (the sheet's Search, #156)" "got $(focus_is)" eq "$(focus_is)" sheet-search
ab press Tab >/dev/null 2>&1
check "Focus trap: Tab from the last control wraps to the wordmark" "got $(focus_is)" eq "$(focus_is)" wordmark
bad=""
for i in 1 2 3 4 5 6 7 8 9 10 11 12 13; do
  ab press Tab >/dev/null 2>&1
  row="$(ev "const a=document.activeElement,h=document.querySelector('[data-top-bar]');return h.contains(a)+'|'+getComputedStyle(a).outlineWidth+'|'+getComputedStyle(a).outlineStyle")"
  case "$row" in true\|2px\|solid) ;; *) bad="$bad [$i:$row]" ;; esac
done
check "Focus trap: 13 Tabs (wrapping past the end) stay in the bar and the sheet, each with the 2px ring" "$bad" eq "$bad" ""
ab press Escape >/dev/null 2>&1
settle

# --- AC-90: scroll lock; the sheet's own box scrolls; closing releases ---------------------------------------------------
fresh / 375 812
spacer
open_menu
ab mouse move 187 740 >/dev/null 2>&1
ab mouse wheel 900 >/dev/null 2>&1
settle 800
got="$(ev "return Math.round(scrollY)+'|'+(document.elementFromPoint(187,740).closest('[data-menu-scrim]')!==null)")"
check "AC-90 a wheel over the page behind the sheet (the scrim) does not scroll it" "got $got" eq "$got" "0|true"
ab press Escape >/dev/null 2>&1
fresh / 375 360
spacer
open_menu
got="$(ev "return document.documentElement.style.overflow+'|'+(document.querySelector('[data-menu-panel]').hasAttribute('data-lenis-prevent'))+'|'+(document.querySelector('[data-menu-panel]').scrollHeight>document.querySelector('[data-menu-panel]').clientHeight)")"
check "AC-90 the page is locked and the sheet is a scrollable data-lenis-prevent box (at 375x360)" "got $got" eq "$got" "hidden|true|true"
ab mouse move 187 200 >/dev/null 2>&1
ab mouse wheel 120 >/dev/null 2>&1
settle 800
got="$(ev "return (document.querySelector('[data-menu-panel]').scrollTop>0)+'|'+Math.round(scrollY)")"
check "AC-90 a wheel over the sheet scrolls the sheet, not the page" "got $got" eq "$got" "true|0"
ab press Escape >/dev/null 2>&1
settle
check "AC-90 closing releases the lock (html overflow cleared)" "" eq "$(ev "return document.documentElement.style.overflow+'|'")" "|"
ab mouse move 187 300 >/dev/null 2>&1
ab mouse wheel 900 >/dev/null 2>&1
settle 1200
got="$(ev "return scrollY>200")"
check "AC-90 after closing a wheel scrolls the page again" "got $got" eq "$got" true

# --- AC-5: the palette and the sheet are one overlay ----------------------------------------------------------------------
fresh / 375 812
open_menu
ab click "[data-top-bar] [data-search]" >/dev/null 2>&1
settle
check "AC-5 Search (the palette bus) closes the sheet first" "" eq "$(expanded)" false
fresh / 375 812
open_menu
ab press Control+k >/dev/null 2>&1
palette_wait true
got="$(palette_state)"
check "AC-5 Ctrl K while the sheet is open closes the sheet and opens the palette: one overlay, page locked" "got $got" eq "$got" "false|true|open|hidden|false"

# --- #156: Search is the last control in the sheet ----------------------------------------------------------------------------
fresh / 375 812
open_menu
got="$(ev "const all=[...document.querySelectorAll('[data-menu-sheet] a[href], [data-menu-sheet] button')];const last=all[all.length-1];const r=last.getBoundingClientRect();const k=last.querySelector('[data-key-hint]');return last.matches('[data-search]')+'|'+last.getAttribute('aria-label')+'|'+(r.height>=44)+'|'+(k?getComputedStyle(k).display:'none')")"
check "#156 the sheet's last control is Search: named, 44px, no key hint" "got $got" eq "$got" "true|Search|true|none"
ab press Shift+Tab >/dev/null 2>&1; ab press Shift+Tab >/dev/null 2>&1
check "#156 Tab order: the sheet's Search is the last focusable (Shift+Tab from the wordmark lands on it)" "got $(focus_is)" eq "$(focus_is)" sheet-search
ab press Tab >/dev/null 2>&1
check "#156 and Tab from it wraps to the wordmark, nothing follows it" "got $(focus_is)" eq "$(focus_is)" wordmark
ab press Shift+Tab >/dev/null 2>&1
ab screenshot "$SHOTS_DIR/topbar-menu-search-375.png" >/dev/null 2>&1
ab press Enter >/dev/null 2>&1
palette_wait true
got="$(palette_state)"
check "#156 Enter on the sheet's Search closes the sheet and opens the palette (data-palette=open, page locked)" "got $got" eq "$got" "false|true|open|hidden|false"
ab press Escape >/dev/null 2>&1
palette_wait false
got="$(palette_state)"
check "#156 Esc closes the palette: scroll unlocked, data-palette gone, the page is live" "got $got" eq "$got" "false|false|none||false"
fresh / 375 812
open_menu
ab click "[data-menu-sheet] [data-search]" >/dev/null 2>&1
settle
check "#156 a tap on the sheet's Search closes the sheet" "" eq "$(expanded)" false

# --- #155: Back then Forward never reopens the sheet ---------------------------------------------------------------------------
fresh / 375 812
open_menu
ab click "[data-menu-sheet] a[href='/about']" >/dev/null 2>&1
ab wait --url "**/about" >/dev/null 2>&1
settle
open_menu
check "#155 setup: the sheet is open on /about" "" eq "$(expanded)" true
ab back >/dev/null 2>&1
ab wait --fn "location.pathname==='/'" >/dev/null 2>&1
settle
got="$(ev "return location.pathname+'|'+document.querySelector('[data-menu-button]').getAttribute('aria-expanded')+'|'+document.documentElement.style.overflow+'|'+document.querySelector('[data-page]').inert")"
check "#155 Back lands on / with the sheet closed, unlocked, the page live" "got $got" eq "$got" "/|false||false"
ab forward >/dev/null 2>&1
ab wait --fn "location.pathname==='/about'" >/dev/null 2>&1
settle
got="$(ev "return location.pathname+'|'+document.querySelector('[data-menu-button]').getAttribute('aria-expanded')+'|'+document.documentElement.style.overflow+'|'+document.querySelector('[data-page]').inert")"
check "#155 Forward lands on /about with the sheet still closed, html overflow empty, [data-page] not inert" "got $got" eq "$got" "/about|false||false"
ab screenshot "$SHOTS_DIR/topbar-forward-closed-375.png" >/dev/null 2>&1
open_menu
ab press Escape >/dev/null 2>&1
settle
check "#155 the sheet still opens and closes normally after Forward" "" eq "$(expanded)" false

# --- a link closes the sheet, the lock is released; the scrim closes it ---------------------------------------------------
fresh / 375 812
open_menu
ab click "[data-menu-sheet] a[href='/about']" >/dev/null 2>&1
ab wait --url "**/about" >/dev/null 2>&1
settle
got="$(ev "return location.pathname+'|'+document.querySelector('[data-menu-button]').getAttribute('aria-expanded')+'|'+document.documentElement.style.overflow+'|'+document.querySelector('[data-page]').inert")"
check "A link closes the sheet; /about loads unlocked and live" "got $got" eq "$got" "/about|false||false"
open_menu
ab click "[data-menu-sheet] a[href='/about']" >/dev/null 2>&1
settle
check "A link to the page the reader is on closes it too" "" eq "$(expanded)" false
open_menu
ab mouse move 187 700 >/dev/null 2>&1
ab mouse down >/dev/null 2>&1; ab mouse up >/dev/null 2>&1
settle
check "Tapping the page under the sheet (the scrim) closes it" "" eq "$(expanded)" false

# --- widening past 768px closes the sheet and returns the rail --------------------------------------------------------------
fresh / 700 900
open_menu
ab set viewport 1280 900 >/dev/null 2>&1
settle 600
got="$(ev "return document.querySelector('[data-menu-button]').getAttribute('aria-expanded')+'|'+document.documentElement.style.overflow+'|'+document.querySelector('[data-page]').inert+'|'+getComputedStyle(document.querySelector('[data-rail]')).display+'|'+getComputedStyle(document.querySelector('[data-top-bar]')).display")"
check "Widening to 1280 closes the sheet, releases the lock; the rail shows and the bar is gone" "got $got" eq "$got" "false||false|flex|none"
fresh / 1280 900
got="$(ev "return getComputedStyle(document.querySelector('[data-top-bar]')).display+'|'+(document.querySelector('[data-rail] [data-key-hint]')?getComputedStyle(document.querySelector('[data-rail] [data-key-hint]')).display:'none')")"
check "#150 -> issue 177: no top bar at 1280; the rail Search is icon-only (its key hint lives in the tooltip)" "got $got" eq "$got" "none|none"

# --- AC-4: 320 and the widest bar width, closed and open ---------------------------------------------------------------------------
for w in 320 700 767; do
  fresh / "$w" 700
  check "AC-4 no horizontal scroll at $w, bar closed" "" eq "$(ev "$SCROLLFIT")" true
  open_menu
  check "AC-4 no horizontal scroll at $w, sheet open" "" eq "$(ev "$SCROLLFIT")" true
  got="$(ev "const b=document.querySelector('[data-top-bar]');return [...b.querySelectorAll('[data-wordmark],[data-menu-button],[data-search]')].every((e)=>e.getBoundingClientRect().right<=innerWidth)")"
  check "AC-4 every bar control is inside the viewport at $w" "got $got" eq "$got" true
  if [ "$w" = 320 ]; then ab screenshot "$SHOTS_DIR/topbar-menu-320.png" >/dev/null 2>&1; fi
done

# --- reduced motion: the sheet changes state with no transition ---------------------------------------------------------------------
fresh / 375 812 reduced-motion
got="$(ev "const s=document.querySelector('[data-menu-sheet]'),p=s.querySelector('[data-menu-panel]');return getComputedStyle(s).transitionDuration+'|'+getComputedStyle(p).transitionDuration")"
check "Reduced motion: the sheet's transitions last 0s" "got $got" eq "$got" "0s|0s"
open_menu
check "Reduced motion: it still opens" "" eq "$(expanded)" true
fresh / 375 812
got="$(ev "const s=document.querySelector('[data-menu-sheet]'),p=s.querySelector('[data-menu-panel]');return getComputedStyle(s).transitionDuration+'|'+getComputedStyle(p).transitionDuration+'|'+getComputedStyle(s).transitionTimingFunction")"
check "Motion on: the sheet fades and slides over --dur-plate (0.18s) on the site ease" "got $got" eq "$got" "0.18s|0.18s|cubic-bezier(0.23, 1, 0.32, 1)"

[ "$failed" -eq 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit "$failed"
