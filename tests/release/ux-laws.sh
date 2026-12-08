#!/usr/bin/env bash
# E08 release gate (#98, part a): the measurable UX laws of EXPERIENCE.md, on every public route. One line per law x route:
#   PASS|FAIL|SKIP <law> <route> <detail>        SKIP = the law has nothing to measure there (printed, never counted as PASS)
#   hick / hick-menu        rail (1440) or opened menu sheet (375) lists 1..7 nav links
#   serial / serial-top / serial-menu   Writing is the first nav link; Search is the last control of the rail, the top bar, the sheet
#   palette-hick, postel    from /: the empty query shows <= 8 rows before scroll in labelled groups; a one-letter typo of a
#                           real heading word lists that heading under Headings
#   peak-end                every /writing/<slug>: QSL end card, a next-read link after it, that link the first focusable after the card
#   von-restorff            at rest (pointer parked at 0,0) <= 1 marker fill, filled active chip or sticker >= 56px in the first view
#   pragnanz, selective-attention, keyhint, keyhint-top, mental-model-nav, mental-model-crumb, cognitive-load
#   doherty-slow            from /, prefetch blocked, network latency 1000ms: a click on About inserts the loader once, at 299..600ms
#                           from the click and before the route commits
#   doherty-fast            from /, 4 rail clicks plus Back and Forward on the unthrottled server: the loader is never inserted
#   doherty-key|theme|concept|inspect|click   the first DOM change after Ctrl+K, the theme toggle, a concept term, an inspect
#                           summary, a rail link is under 400ms (SKIP when the route has no such control)
#   jakob-ctrlk, jakob-esc-palette   on every route Ctrl+K opens dialog[data-palette-dialog][open] with the input focused; Esc closes it
#   jakob-esc-concept, jakob-esc-dock, jakob-esc-menu   Esc closes the concept card (1440), the dock list (articles) and the menu sheet (375)
#   jakob-wordmark, jakob-wordmark-375   the wordmark links to /
#   jakob-back-scroll|inspect|theme   on the first article: scroll to 60%, open the first inspect block, switch to dark, follow the
#                           next-read link, Back: scrollY within 50px, the block still open, the theme still dark
# The page-side measuring is ux-laws.js. The script files nothing.
# Needs a production server: npm run build && npx next start -p <port>
# Env: BASE_URL (default http://localhost:3103), ROUTES (space-separated override of routes.ts).
# No -e: every law x route prints a line; the exit code is 1 when any line is FAIL. Waits are conditions with a limit.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3103}"
HERE="$(cd "$(dirname "$0")" && pwd)"
. "$HERE/status.sh"
SESSION="$(agent-browser session id --scope worktree --prefix rel-uxlaws-$$)"
failed=0

# Git Bash rewrites a lone "/" and "/ab" into a Windows path; keys and selectors go through untouched.
ab() { MSYS2_ARG_CONV_EXCL='*' agent-browser --session "$SESSION" "$@"; }
ev() { ab eval "$1" 2>/dev/null | tail -1 | tr -d '"' | tr -d '\r'; }
tmp="$(mktemp -d)"
throttle_pid=""
# Network emulation lasts as long as throttle.mjs lives (its CDP session): throttle_off ends it.
throttle_off() {
  [ -n "$throttle_pid" ] && kill "$throttle_pid" >/dev/null 2>&1
  throttle_pid=""
}
trap 'throttle_off; ab close >/dev/null 2>&1 || true; rm -rf "$tmp"' EXIT
throttle_on() { # throttle_on <latency ms>
  : >"$tmp/throttle.log"
  node "$HERE/throttle.mjs" "$(ab get cdp-url 2>/dev/null | tr -d '\r')" "$BASE_URL" "$1" >"$tmp/throttle.log" 2>&1 &
  throttle_pid=$!
  for _ in $(seq 1 300); do grep -q THROTTLED "$tmp/throttle.log" && return 0; ab wait --fn 'true' >/dev/null 2>&1; done
  return 1
}

routes="${ROUTES:-}"
if [ -z "$routes" ]; then
  routes="$(node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON "$HERE/routes.ts" "$BASE_URL")" \
    || { echo "FAIL preflight: routes.ts could not build the route list from $BASE_URL"; exit 1; }
fi
[ -n "$routes" ] || { echo "FAIL preflight: the route list is empty"; exit 1; }
[ "$(doc_status "$BASE_URL/")" = 200 ] || { echo "FAIL preflight: $BASE_URL/ is not answering 200"; exit 1; }

# load <route> <width>: open it light at that width, wait for the load, inject ux-laws.js, park the pointer at (0,0).
load() {
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" 900 >/dev/null 2>&1
  ab set media light >/dev/null 2>&1
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --fn "document.readyState==='complete'" >/dev/null 2>&1
  ab eval --stdin <"$HERE/ux-laws.js" >/dev/null 2>&1
  ab mouse move 0 0 >/dev/null 2>&1
  [ "$(ev "typeof window.__ux")" = object ] && [ "$(ev "window.__ux.arm()")" = armed ]
}

# law <name> <route> <js call>: one reading "STATUS|detail" from the page becomes one output line.
law() {
  local reading status
  reading="$(ev "$3")"; status="${reading%%|*}"
  case "$status" in
    PASS | SKIP) echo "$status $1 $2 ${reading#*|}" ;;
    FAIL) echo "FAIL $1 $2 ${reading#*|}"; failed=1 ;;
    *) echo "FAIL $1 $2 no reading from the page (got: ${reading:-nothing})"; failed=1 ;;
  esac
}

# keyhint <law> <route>: Tab from the top until the search button is focused (a script focus() after a pointer action is
# not :focus-visible, so the tooltip would never open), then read the tooltip's hint.
keyhint() {
  local i=0
  ev "document.activeElement && document.activeElement.blur(); 1" >/dev/null
  while [ "$i" -lt 30 ]; do
    i=$((i + 1))
    ab press Tab >/dev/null 2>&1
    [ "$(ev "window.__ux.searchFocused()")" = yes ] && break
  done
  if [ "$i" -ge 30 ] && [ "$(ev "window.__ux.searchFocused()")" != yes ]; then
    echo "FAIL $1 $2 Tab did not reach [data-search] in 30 presses"; failed=1
  else
    law "$1" "$2" "window.__ux.tooltipHint()"
  fi
}

# act_on <selector> <law> <route> <gone>: mark the first usable match of <selector>, click it, read the first change after it.
# No match prints SKIP (the route has no such control).
respond_to() {
  if [ "$(ev "window.__ux.mark('$1')")" != ok ]; then echo "SKIP $2 $3 no $4 on this route"; return 1; fi
  ev "window.__ux.reset()" >/dev/null
  ab click "[data-ux-target]" >/dev/null 2>&1
  law "$2" "$3" "window.__ux.respond()"
}

# esc_dock <route>: the dock list (shown under 1280 wide, on articles) opens from its button and Esc closes it.
esc_dock() {
  local route="$1"
  if [ "$(ev "window.__ux.mark('[data-dock] button[aria-expanded][aria-controls]')")" = ok ]; then
    ab click "[data-ux-target]" >/dev/null 2>&1
    if [[ "$(ev "window.__ux.attrIs('[data-ux-target]','aria-expanded','true')")" == PASS* ]]; then
      ab press Escape >/dev/null 2>&1
      law jakob-esc-dock "$route" "window.__ux.attrIs('[data-ux-target]','aria-expanded','false')"
    else echo "FAIL jakob-esc-dock $route the dock list did not open from its button"; failed=1; fi
  else echo "SKIP jakob-esc-dock $route no dock on this route"; fi
}

# jakob_1440 <route>: the keys and controls a reader already knows, at 1440, on a loaded route. Ends by leaving the route.
jakob_1440() {
  local route="$1" orig
  ev "window.__ux.reset()" >/dev/null
  ab press Control+k >/dev/null 2>&1
  law doherty-key "$route" "window.__ux.respond()"
  law jakob-ctrlk "$route" "window.__ux.paletteOpen()"
  ab press Escape >/dev/null 2>&1
  law jakob-esc-palette "$route" "window.__ux.paletteClosed()"
  law jakob-wordmark "$route" "window.__ux.wordmark()"

  orig="$(ev "window.__ux.theme()")"
  ev "window.__ux.reset()" >/dev/null
  if ab click "[data-rail] [data-theme-toggle]" >/dev/null 2>&1; then
    law doherty-theme "$route" "window.__ux.respond()"
    ab click "[data-rail] [data-theme-toggle]" >/dev/null 2>&1
    ev "window.__ux.attrIs('html','data-theme','$orig')" >/dev/null # back to the theme the next route expects
  else echo "FAIL doherty-theme $route could not click [data-rail] [data-theme-toggle]"; failed=1; fi

  if respond_to 'button[data-concept]' doherty-concept "$route" "concept term"; then
    if [[ "$(ev "window.__ux.attrIs('[data-ux-target]','aria-expanded','true')")" == PASS* ]]; then
      ab press Escape >/dev/null 2>&1
      law jakob-esc-concept "$route" "window.__ux.attrIs('[data-ux-target]','aria-expanded','false')"
    else echo "FAIL jakob-esc-concept $route the concept card did not pin on click"; failed=1; fi
  else echo "SKIP jakob-esc-concept $route no concept term on this route"; fi

  respond_to 'details[data-inspect] > summary' doherty-inspect "$route" "inspect block" >/dev/null || echo "SKIP doherty-inspect $route no inspect block on this route"

  if [ "$(ev "window.__ux.markNav()")" = ok ]; then
    ev "window.__ux.reset()" >/dev/null
    ab click "[data-ux-target]" >/dev/null 2>&1
    law doherty-click "$route" "window.__ux.respond()"
  else echo "FAIL doherty-click $route no rail link leaves this route"; failed=1; fi
}

# --- palette (AC-2): from / at 1440 ---------------------------------------------------------------------------------------
if load / 1440; then
  ab press Control+k >/dev/null 2>&1
  # Condition wait (limit 10s): the dialog is open and the index has landed (the palette fetches it after first paint).
  got="$(ev "(async()=>{for(let i=0;i<200;i++){if(document.querySelector('[data-palette-dialog]')?.open&&document.querySelectorAll('[data-palette-dialog] [role=option]').length>0)return 'ready';await new Promise(r=>setTimeout(r,50))}return 'timeout'})()")"
  if [ "$got" = ready ]; then
    law palette-hick / "window.__ux.paletteRows()"
    typo="$(ev "window.__ux.pickTypo()")"
    if [ -n "$typo" ] && ab fill "[data-palette-input]" "$typo" >/dev/null 2>&1; then law postel / "window.__ux.typoListed()"
    else echo "FAIL postel / could not pick a heading word from /search-index.json or fill the palette input"; failed=1; fi
  else
    echo "FAIL palette-hick / the palette did not open with rows after Ctrl+K (limit 10s)"; failed=1
    echo "FAIL postel / the palette did not open"; failed=1
  fi
else
  echo "FAIL palette-hick / page did not load or ux-laws.js did not inject"; failed=1
  echo "FAIL postel / page did not load or ux-laws.js did not inject"; failed=1
fi

for route in $routes; do
  got="$(doc_status "$BASE_URL$route")"; want="$(want_status "$route")"
  if [ "$got" != "$want" ]; then echo "FAIL status $route document answered $got, want $want"; failed=1; continue; fi

  # 1440: the rail.
  if load "$route" 1440; then
    law hick "$route" "window.__ux.hick()"
    law serial "$route" "window.__ux.serial('rail')"
    law von-restorff "$route" "window.__ux.highlights()"
    law pragnanz "$route" "window.__ux.pragnanz()"
    law selective-attention "$route" "window.__ux.fixedBars()"
    law mental-model-nav "$route" "window.__ux.navCurrent()"
    law mental-model-crumb "$route" "window.__ux.crumb()"
    law keyhint-attr "$route" "window.__ux.keyAttr()"
    keyhint keyhint "$route"
    if [[ "$route" == /writing/* ]]; then
      law peak-end "$route" "window.__ux.endCard()"
      law cognitive-load "$route" "window.__ux.proseFrames()"
    else
      echo "SKIP peak-end $route not an article"
      echo "SKIP cognitive-load $route not an article"
    fi
    jakob_1440 "$route"
  else
    echo "FAIL hick $route 1440 page did not load or ux-laws.js did not inject"; failed=1
  fi

  # 375: the top bar closed, then the menu sheet opened.
  if load "$route" 375; then
    law serial-top "$route" "window.__ux.serial('top')"
    law selective-attention-375 "$route" "window.__ux.fixedBars()"
    law keyhint-attr-375 "$route" "window.__ux.keyAttr()"
    keyhint keyhint-top "$route"
    ab click "[data-menu-button]" >/dev/null 2>&1
    if ab wait --fn "document.querySelector('[data-menu-sheet]')?.dataset.open==='true'" >/dev/null 2>&1; then
      law hick-menu "$route" "window.__ux.hick()"
      law serial-menu "$route" "window.__ux.serial('sheet')"
      law mental-model-nav-375 "$route" "window.__ux.navCurrent()"
      ab press Escape >/dev/null 2>&1
      law jakob-esc-menu "$route" "window.__ux.menuClosed()"
      law jakob-wordmark-375 "$route" "window.__ux.wordmark()"
      esc_dock "$route"
    else
      echo "FAIL hick-menu $route the menu sheet did not open from [data-menu-button]"; failed=1
    fi
  else
    echo "FAIL hick-menu $route page did not load or ux-laws.js did not inject at 375"; failed=1
  fi
done

# --- Doherty, the loader (AC-3): from / at 1440 --------------------------------------------------------------------------
# Slow: the route's prefetch is blocked while / loads, then the network gets 1000ms latency, so the click has to fetch.
ab network route '*_rsc=*' --abort >/dev/null 2>&1
if load / 1440; then
  ab network unroute >/dev/null 2>&1
  # The loader fetches its first pile on idle after load; the click below needs it there before the throttle.
  ab wait --fn 'performance.getEntriesByType("resource").filter((e)=>/-64@[12]x\.webp$/.test(e.name)).length >= 3' >/dev/null 2>&1
  if throttle_on 1000; then
    ab click '[data-rail] nav a[href="/about"]' >/dev/null 2>&1
    ab wait '[data-about]' >/dev/null 2>&1
    ab wait --fn '!document.querySelector("[data-route-loader]")' >/dev/null 2>&1
    throttle_off
    law doherty-slow / "window.__ux.loaderSlow()"
  else echo "FAIL doherty-slow / the network throttle did not start: $(cat "$tmp/throttle.log")"; failed=1; fi
else
  ab network unroute >/dev/null 2>&1
  echo "FAIL doherty-slow / page did not load or ux-laws.js did not inject"; failed=1
fi
throttle_off
# Fast: prefetched rail navigations, then Back and Forward, never insert the loader.
if load / 1440; then
  at_root='location.pathname === "/" && !document.querySelector("[data-about]")'
  for _ in 1 2; do
    ab click '[data-rail] nav a[href="/about"]' >/dev/null 2>&1
    ab wait '[data-about]' >/dev/null 2>&1
    ab click '[data-rail] nav a[href="/"]' >/dev/null 2>&1
    ab wait --fn "$at_root" >/dev/null 2>&1
  done
  ab back >/dev/null 2>&1
  ab wait '[data-about]' >/dev/null 2>&1
  ab forward >/dev/null 2>&1
  ab wait --fn "$at_root" >/dev/null 2>&1
  ab wait --fn 'performance.now() - window.__uxr.ready.at(-1) > 600' >/dev/null 2>&1
  law doherty-fast / "window.__ux.loaderFast(4)"
else echo "FAIL doherty-fast / page did not load or ux-laws.js did not inject"; failed=1; fi

# --- Jakob, Back (AC-6): on the first article ----------------------------------------------------------------------------
art="$(tr ' ' '\n' <<<"$routes" | grep '^/writing/' | head -1)"
if [ -z "$art" ]; then echo "FAIL jakob-back / no /writing/<slug> route in the route list"; failed=1
elif load "$art" 1440; then
  [ "$(ev "window.__ux.mark('details[data-inspect] > summary')")" = ok ] && ab click "[data-ux-target]" >/dev/null 2>&1
  ab click "[data-rail] [data-theme-toggle]" >/dev/null 2>&1
  ev "window.__ux.scrollTo60()" >/dev/null
  next="$(ev "window.__ux.leave()")"
  if [ "$(ev "window.__ux.attrIs('html','data-theme','dark')" | cut -d'|' -f1)" != PASS ]; then echo "FAIL jakob-back $art the theme did not switch to dark before leaving"; failed=1
  elif [ "$next" = none ] || [ -z "$next" ]; then echo "FAIL jakob-back $art no next-read link in the end card"; failed=1
  else
    ab wait --fn "location.pathname === '$next'" >/dev/null 2>&1
    ab back >/dev/null 2>&1
    ab wait --fn "location.pathname === '$art'" >/dev/null 2>&1
    ab eval --stdin <"$HERE/ux-laws.js" >/dev/null 2>&1 # in case Back reloaded the page; the note is in sessionStorage
    law jakob-back-scroll "$art" "window.__ux.backCheck()"
    law jakob-back-inspect "$art" "window.__ux.inspectOpen()"
    law jakob-back-theme "$art" "window.__ux.attrIs('html','data-theme','dark')"
  fi
else echo "FAIL jakob-back $art page did not load or ux-laws.js did not inject"; failed=1; fi


[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
