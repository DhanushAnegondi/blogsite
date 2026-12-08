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
# The page-side measuring is ux-laws.js. The script files nothing. Part b (Doherty, Jakob) is a later card.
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
trap 'ab close >/dev/null 2>&1 || true' EXIT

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
  [ "$(ev "typeof window.__ux")" = object ]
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
    else
      echo "FAIL hick-menu $route the menu sheet did not open from [data-menu-button]"; failed=1
    fi
  else
    echo "FAIL hick-menu $route page did not load or ux-laws.js did not inject at 375"; failed=1
  fi
done

[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
