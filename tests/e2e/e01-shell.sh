#!/usr/bin/env bash
# E01 shell flow (#24, #124, #141): rail and index column sizes at 1440/1200/1024, rail DOM order, nav count with the
# flag off or on, current-route bar, skip link (hidden, 44px, ring, Enter focuses main), search hint, 44px + ring on
# every rail control, a pressed lens button scales once and a forwarded ref reaches the tooltip anchor, phone top bar.
# Needs a dev server on the 4-series fixture. Run it twice, once per flag value, restarting the server in between:
#   CONTENT_DIR=tests/fixtures/shell-content npm run dev -- -p 3101                       then  SUGGESTIONS=off bash tests/e2e/e01-shell.sh
#   ENABLE_SUGGESTIONS=1 CONTENT_DIR=tests/fixtures/shell-content npm run dev -- -p 3101  then  SUGGESTIONS=on  bash tests/e2e/e01-shell.sh
# Env: BASE_URL (default http://localhost:3101), SHOTS_DIR (default results/e01/shots), SUGGESTIONS (off|on, default off).
# No -e: every check prints PASS/FAIL. The palette bus call of the search button is covered by tests/e01/rail.test.ts.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e01/shots}"
SUGGESTIONS="${SUGGESTIONS:-off}"
SESSION="$(agent-browser session id --scope worktree --prefix e01-shell)"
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
ge() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a>=b)}'; }
le() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a<=b)}'; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <path> <width> <height>: a clean page at a size (the first navigation after a compile can abort)
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" "$3" >/dev/null 2>&1
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait "[data-nav-link]" >/dev/null 2>&1
  if [ "$2" -ge 1024 ]; then ab wait "[data-rail] [data-theme-toggle]" >/dev/null 2>&1; fi # the toggle mounts after hydration
}
SCROLLFIT="return document.documentElement.scrollWidth<=window.innerWidth"
if [ "$SUGGESTIONS" = on ]; then LINKS=7; else LINKS=6; fi

# --- AC-1: sizes at 1440, 1200 and 1024 -------------------------------------------------------------------------
for w in 1440 1200 1024; do
  fresh / "$w" 900
  got="$(ev "return document.querySelector('[data-rail]').getBoundingClientRect().width")"
  check "AC-1 rail is 220px at $w" "got $got" eq "$got" 220
  got="$(ev "return document.querySelector('main').getBoundingClientRect().width")"
  check "AC-1 index column is 560px at $w" "got $got" eq "$got" 560
  got="$(ev "const r=document.querySelector('[data-rail]').getBoundingClientRect(),m=document.querySelector('main').getBoundingClientRect();return Math.round(m.left-r.right)")"
  check "AC-1 gap between rail and index is 40px at $w" "got $got" eq "$got" 40
  check "AC-1 no horizontal scroll at $w" "" eq "$(ev "$SCROLLFIT")" true
  if [ "$w" -ge 1200 ]; then
    got="$(ev "const p=document.querySelector('[data-preview]').getBoundingClientRect(),l=document.querySelector('[data-index-row]').getBoundingClientRect(),r=document.querySelector('[data-rail]').getBoundingClientRect();return (p.left>=l.right)+'|'+(p.right<=innerWidth)+'|'+(p.left>=r.right)")"
    check "AC-1 preview pane sits right of the column, inside the viewport at $w" "got $got" eq "$got" "true|true|true"
  else
    check "AC-1 no preview pane at $w" "" eq "$(ev "return document.querySelectorAll('[data-preview]').length")" 0
  fi
  ab screenshot "$SHOTS_DIR/shell-$w.png" >/dev/null 2>&1
done

# --- AC-2 rail DOM order, AC-3 count, AC-4 current route, AC-6 search ------------------------------------------
fresh / 1440 900
got="$(ev "
const q=(s)=>document.querySelector(s);
const seq=['[data-rail] [data-wordmark]','[data-rail-description]','[data-rail] nav','[data-rail] [data-theme-toggle]','[data-rail] [data-search]'].map(q);
const ok=seq.every((el,i)=>i===0||(seq[i-1].compareDocumentPosition(el)&Node.DOCUMENT_POSITION_FOLLOWING)!==0);
return ok+'|'+q('[data-rail]').tagName+'|'+q('[data-rail] nav').getAttribute('aria-label')")"
check "AC-2 rail order: wordmark, description, nav, Theme, Search" "got $got" eq "$got" "true|HEADER|Site"
got="$(ev "return document.querySelector('[data-rail] [data-wordmark]').getAttribute('href')+'|'+getComputedStyle(document.querySelector('[data-rail] [data-wordmark]')).fontFamily.split(',')[0].includes('Pirata')")"
check "Jakob: the wordmark links to / and is set in Pirata One" "got $got" eq "$got" "/|true"
got="$(ev "const a=[...document.querySelectorAll('[data-rail] [data-nav-link]')];return a.length+'|'+a[0].textContent+'|'+a.at(-1).textContent+'|'+a.some((x)=>x.getAttribute('href')==='/suggestions')")"
if [ "$SUGGESTIONS" = on ]; then want="7|Writing|Suggestions|true"; else want="6|Writing|About|false"; fi
check "AC-3 flag $SUGGESTIONS: $LINKS links, Writing first" "got $got" eq "$got" "$want"
got="$(ev "return [...document.querySelectorAll('[data-rail] [data-nav-link]')].map((a)=>a.getAttribute('href')).join(',')")"
if [ "$SUGGESTIONS" = on ]; then want="/,/series/atlas,/series/papers,/series/pipelines,/series/streaming,/about,/suggestions"; else want="/,/series/atlas,/series/papers,/series/pipelines,/series/streaming,/about"; fi
check "AC-3 series come in metadata order, About next" "got $got" eq "$got" "$want"
got="$(ev "const b=document.querySelector('[data-rail] [data-search]');return b.tagName+'|'+[...b.childNodes].filter((n)=>n.nodeType===3).map((n)=>n.textContent).join('')+'|'+b.querySelector('[data-key-hint]').textContent+'|'+b.getAttribute('aria-label')")"
case "$(ev "return navigator.platform")" in Mac*|iP*) hint=$'\u2318 K' ;; *) hint="Ctrl K" ;; esac
check "AC-6 search button shows its key hint inline" "got $got" eq "$got" "BUTTON|Search|$hint|Search"
got="$(ev "return document.querySelector('[data-rail] [data-nav-link][aria-current]').textContent+'|'+document.querySelectorAll('[data-rail] [aria-current]').length")"
check "AC-4 on /: Writing is current, only one" "got $got" eq "$got" "Writing|1"

fresh /about 1440 900
got="$(ev "
const a=document.querySelector('[data-rail] [data-nav-link][href=\"/about\"]');
const bar=getComputedStyle(a,'::before');
const other=[...document.querySelectorAll('[data-rail] [data-nav-link]')].filter((x)=>x!==a).map((x)=>getComputedStyle(x,'::before').opacity);
return a.getAttribute('aria-current')+'|'+bar.width+'|'+(bar.backgroundColor===getComputedStyle(a).color)+'|'+bar.opacity+'|'+other.every((o)=>o==='0')")"
check "AC-4 /about: About has aria-current=page and a 2px gray-12 bar, no other bar" "got $got" eq "$got" "page|2px|true|1|true"
got="$(ev "return document.querySelectorAll('[data-rail] [aria-current]').length")"
check "AC-4 /about: exactly one aria-current" "got $got" eq "$got" 1
# #151: the link colour and the bar opacity fade on the colour duration and the one curve; reduced motion ends in the same state.
NAVFADE="const a=document.querySelector('[data-rail] [data-nav-link][href=\"/about\"]');const l=getComputedStyle(a),b=getComputedStyle(a,'::before');return [l.transitionProperty.includes('color'),b.transitionProperty,l.transitionDuration,b.transitionDuration,l.transitionTimingFunction,b.transitionTimingFunction,b.opacity].join('|')"
got="$(ev "$NAVFADE")"
check "#151 link colour and bar opacity fade 0.15s on --ease" "got $got" eq "$got" "true|opacity|0.15s|0.15s|cubic-bezier(0.23, 1, 0.32, 1)|cubic-bezier(0.23, 1, 0.32, 1)|1"
ab set media light reduced-motion >/dev/null 2>&1
got="$(ev "$NAVFADE")"
check "#151 reduced motion: duration 0s, bar still at opacity 1" "got $got" eq "$got" "true|opacity|0s|0s|cubic-bezier(0.23, 1, 0.32, 1)|cubic-bezier(0.23, 1, 0.32, 1)|1"
ab set media light >/dev/null 2>&1
ab screenshot "$SHOTS_DIR/shell-about-1440.png" >/dev/null 2>&1

# --- AC-5 and #124: skip link ------------------------------------------------------------------------------------
for path in / /about; do
  fresh "$path" 1280 800
  got="$(ev "const s=document.querySelector('[data-skip-link]');const r=s.getBoundingClientRect();const first=[...document.querySelectorAll('a[href],button,input,select,textarea,[tabindex]:not([tabindex=\"-1\"])')][0];return (r.width<=1&&r.height<=1)+'|'+(first===s)")"
  check "#124 $path: skip link is hidden at rest and first in the DOM" "got $got" eq "$got" "true|true"
  ab press Tab >/dev/null 2>&1
  got="$(ev "const s=document.activeElement;const r=s.getBoundingClientRect();const c=getComputedStyle(s);return s.textContent+'|'+Math.round(r.width>=44)+'|'+(r.height>=44)+'|'+c.outlineWidth+'|'+c.outlineStyle+'|'+c.outlineOffset+'|'+(r.left>=0&&r.top>=0)")"
  check "AC-5 $path: first Tab focuses Skip to content, visible, >=44px, 2px ring at 2px offset" "got $got" eq "$got" "Skip to content|1|true|2px|solid|2px|true"
  ab screenshot "$SHOTS_DIR/shell-skip-$(echo "$path" | tr / _).png" >/dev/null 2>&1
  ab press Enter >/dev/null 2>&1
  sleep 0.3
  got="$(ev "const a=document.activeElement;return a.tagName+'|'+a.id")"
  check "AC-5 $path: Enter moves focus to main" "got $got" eq "$got" "MAIN|main"
  ab press Tab >/dev/null 2>&1
  got="$(ev "const a=document.activeElement;return document.querySelector('[data-rail]').contains(a)")"
  check "AC-5 $path: the Tab after Enter continues inside the page, not at the top of the rail" "got $got" eq "$got" false
done

# --- AC-7: Tab through the rail: every control >= 44px with the ring; Search is last ----------------------------
fresh / 1440 900
ab press Tab >/dev/null 2>&1
bad="" seen=0
for _ in $(seq 1 14); do
  ab press Tab >/dev/null 2>&1
  row="$(ev "const a=document.activeElement;const r=a.getBoundingClientRect();const c=getComputedStyle(a);return (document.querySelector('[data-rail]').contains(a)?'rail':'out')+'|'+(a.dataset.search!==undefined?'search':(a.getAttribute('href')||a.getAttribute('aria-label')))+'|'+(r.width>=44&&r.height>=44)+'|'+c.outlineWidth+'|'+c.outlineStyle+'|'+c.outlineOffset")"
  case "$row" in rail*) seen=$((seen + 1)) ;; *) break ;; esac
  case "$row" in *"|true|2px|solid|2px") ;; *) bad="$bad [$row]" ;; esac
  case "$row" in rail\|search\|*) last=search ;; *) last="" ;; esac
done
check "AC-7 every rail control (wordmark, $LINKS links, Theme, Search = $((LINKS + 3))) is >=44x44 with a 2px ring at 2px offset" "$bad" eq "$seen$bad" "$((LINKS + 3))"
check "AC-2 Tab order: Search is the last rail control" "" eq "${last:-}" search
ab press Tab >/dev/null 2>&1
check "AC-2 the Tab after Search leaves the rail" "" eq "$(ev "return document.querySelector('[data-rail]').contains(document.activeElement)")" false

# --- #141: a pressed lens button scales once; a forwarded ref reaches the tooltip anchor --------------------------
fresh / 1440 900
SCALE_FN='const sc=(el)=>{const s=getComputedStyle(el);const m=s.transform==="none"?1:parseFloat(s.transform.slice(7));const p=s.scale==="none"?1:parseFloat(s.scale);return +(m*p).toFixed(4)};'
pos="$(ev "const r=document.querySelector('[data-rail] [data-theme-toggle]').getBoundingClientRect();return Math.round(r.left+r.width/2)+' '+Math.round(r.top+r.height/2)")"
ab mouse move ${pos% *} ${pos#* } >/dev/null 2>&1
sleep 0.5
got="$(ev "const s=document.querySelector('[data-tooltip-surface]');return s.dataset.state+'|'+s.querySelector('[data-active]').innerText.trim()")"
check "#141 the theme toggle is the tooltip anchor (ref reached the button)" "got $got" eq "$got" "open|Dark mode"
ab mouse down >/dev/null 2>&1
sleep 0.4
got="$(ev "$SCALE_FN const b=document.querySelector('[data-rail] [data-theme-toggle]');return sc(b)+'|'+b.getBoundingClientRect().width.toFixed(1)")"
check "#141 pressed toggle: scale 0.97 once (width 42.7)" "got $got" eq "$got" "0.97|42.7"
ab mouse up >/dev/null 2>&1
sleep 0.3
ab click "[data-rail] [data-theme-toggle]" >/dev/null 2>&1
got="$(ev "const b=document.querySelector('[data-rail] [data-theme-toggle]');return b.querySelectorAll('svg').length+'|'+(b.querySelectorAll('svg *').length>0)+'|'+[...b.querySelectorAll('svg *')].flatMap((e)=>e.getAnimations()).length")"
check "#141 the toggle's icon animates after a click (icon motion found its svg through the merged ref)" "got $got" ge "${got##*|}" 1

# --- phone: top bar, no rail ------------------------------------------------------------------------------------
fresh / 375 812
got="$(ev "const t=document.querySelector('[data-top-bar]'),r=document.querySelector('[data-rail]');return getComputedStyle(r).display+'|'+t.getBoundingClientRect().height+'|'+(document.querySelector('[data-search]:not([data-rail] *)')!==null)")"
check "phone: rail is gone, top bar is 56px with Search" "got $got" eq "$got" "none|56|true"
check "phone: no horizontal scroll" "" eq "$(ev "$SCROLLFIT")" true
got="$(ev "const r=document.querySelector('[data-top-bar] [data-search]').getBoundingClientRect();const w=document.querySelector('[data-top-bar] [data-wordmark]').getBoundingClientRect();return (r.height>=44&&r.width>=44)+'|'+(w.height>=44)+'|'+(w.right<=r.left)")"
check "phone: top bar controls are >=44px, Search is right of the wordmark" "got $got" eq "$got" "true|true|true"
got="$(ev "const b=document.querySelector('[data-top-bar] [data-search]'),k=b.querySelector('[data-key-hint]');return (k?getComputedStyle(k).display:'none')+'|'+b.getAttribute('aria-label')+'|'+(b.getBoundingClientRect().height>=44)")"
check "#150 phone: the key hint is hidden, Search keeps its name and 44px" "got $got" eq "$got" "none|Search|true"
ab press Tab >/dev/null 2>&1
check "phone: first Tab is the skip link" "" eq "$(ev "return document.activeElement.textContent")" "Skip to content"
ab screenshot "$SHOTS_DIR/shell-375.png" >/dev/null 2>&1

[ "$failed" -eq 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit "$failed"
