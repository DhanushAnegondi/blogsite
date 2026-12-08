#!/usr/bin/env bash
# E01 highlight plate flow (#22; #177: dot-grid plate, no preview pane): one plate node moved by transform (180ms on
# --ease) for hover and keyboard focus, no pane and no grey cover box at any width, plate jumps under reduced motion,
# CLS 0, plate starts < 400ms after hover.
# Needs a dev server on the index fixtures:
#   CONTENT_DIR=tests/fixtures/index-content npm run dev -- -p 3101
# Env: BASE_URL (default http://localhost:3101), SHOTS_DIR (default results/e01/shots).
# No -e: every check prints PASS/FAIL. Each eval is an async IIFE (own scope; `await` and `return` allowed).
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e01/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e01-plate-$$)"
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
le() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a<=b)}'; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

R1='[data-index-row=attention-revisited]'
R2='[data-index-row=batch-loads]'
R3='[data-index-row=idempotent-loads]'
# the index list's plate; the search palette mounts a second [data-plate] of its own (E03)
PLATE_SEL='[data-plate]:not([data-results] [data-plate])'
PLATE="document.querySelector('${PLATE_SEL}')"
# translateY of the plate, read from its inline transform (what the code set, not mid-animation)
PLATE_Y="parseFloat((${PLATE}.style.transform.match(/translateY\\(([\\d.]+)px/)||[0,-1])[1])"
ROW_TOP() { echo "document.querySelector('$1').offsetTop"; }

open_page() { # the first navigation after a compile can abort; retry
  ab open "$BASE_URL/" >/dev/null 2>&1 || ab open "$BASE_URL/" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait "[data-index-row]" >/dev/null 2>&1
}
at_width() { # at_width <w> <h> [media flags...]
  local w="$1" h="$2"
  shift 2
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$w" "$h" >/dev/null 2>&1
  ab set media "${1:-light}" "${@:2}" >/dev/null 2>&1
  open_page
}
# Page-side probes installed before any interaction: layout shifts, and pointer-to-plate delay.
PROBES="
window.__cls = 0;
new PerformanceObserver((l) => { for (const e of l.getEntries()) if (!e.hadRecentInput) window.__cls += e.value; }).observe({ type: 'layout-shift', buffered: true });
window.__lag = [];
document.addEventListener('pointerover', (ev) => {
  const row = ev.target.closest && ev.target.closest('[data-index-row]');
  if (!row) return;
  const t0 = performance.now();
  const tick = () => {
    const p = document.querySelector('${PLATE_SEL}');
    if (p && getComputedStyle(p).transform !== 'none' && p.hasAttribute('data-shown')) window.__lag.push(performance.now() - t0);
    else if (performance.now() - t0 < 1000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, true);
window.__plate0 = document.querySelector('${PLATE_SEL}');
return 'ok';
"

# Wide: AC-1, AC-2, AC-5 and the UX laws.
at_width 1440 900 || { echo "FAIL open $BASE_URL/: navigation failed"; exit 1; }
ev "$PROBES" >/dev/null
got="$(ev "return document.querySelectorAll('${PLATE_SEL}').length")"
check "AC-1 exactly one plate node" "got $got" eq "$got" 1
got="$(ev "return ${PLATE}.hasAttribute('data-shown')")"
check "plate is hidden at rest" "got $got" eq "$got" false

ab hover "$R2" >/dev/null 2>&1
ab wait 300 >/dev/null 2>&1
want="$(ev "return $(ROW_TOP "$R2")")"
got="$(ev "return ${PLATE_Y}")"
check "AC-1 hover row 2: plate sits on row 2" "got $got want $want" eq "$got" "$want"
got="$(ev "const s = getComputedStyle(${PLATE}); return [s.transitionProperty, s.transitionDuration, s.transitionTimingFunction].join('|')")"
check "AC-1 transform transitions 180ms on --ease" "got $got" eq "$got" "transform, height, opacity|0.18s|cubic-bezier(0.23, 1, 0.32, 1)"
got="$(ev "return ${PLATE}.getBoundingClientRect().height")"
check "plate is as tall as the 37px row (#184)" "got $got" eq "$got" 37
got="$(ev "const z = getComputedStyle(${PLATE}).zIndex, t = document.querySelector('$R2 [data-index-title]').getBoundingClientRect(); const e = document.elementFromPoint(t.x + 4, t.y + t.height / 2); return z + '|' + (e && e.closest('[data-index-row]') ? 'row' : 'other')")"
check "plate sits behind the row text" "got $got" eq "$got" "-10|row"

# #177 AC-4: the plate is the dot grid, and hovering a row shows nothing beside the list (no pane, no grey cover box).
got="$(ev "const s = getComputedStyle(${PLATE}); return [s.backgroundImage.startsWith('radial-gradient'), s.backgroundSize, s.borderTopLeftRadius, s.boxShadow.includes('inset')].join('|')")"
check "#177 plate is a 6px dot grid with an inset hairline on a 6px radius" "got $got" eq "$got" "true|6px 6px|6px|true"
got="$(ev "return document.querySelectorAll('[data-preview], [data-preview-cover], [role=img][aria-label^=\"Cover\"]').length")"
check "#177 AC-4 hovering a row shows no preview pane and no cover box" "got $got" eq "$got" 0
got="$(ev "const l = window.__lag; return l.length ? l[0] : 99999")"
check "Doherty: plate moved < 400ms after hover" "got ${got}ms" le "$got" 400
got="$(ev "return window.__cls")"
check "AC-5 CLS contribution is 0 after hover" "got $got" eq "$got" 0
ab screenshot "$SHOTS_DIR/plate-1440-hover.png" >/dev/null 2>&1

# AC-1 / INV-5: keyboard focus moves the same node, and the preview follows. Tab to row 1, Down twice.
open_page
ev "$PROBES" >/dev/null
for _ in $(seq 1 20); do # the skip link, the rail's controls, then row 1
  ab press Tab >/dev/null 2>&1
  [ "$(ev "return document.activeElement.hasAttribute('data-index-row')")" = true ] && break
done
want="$(ev "return $(ROW_TOP "$R1")")"
got="$(ev "return ${PLATE_Y}")"
check "AC-1 Tab to row 1: plate sits on row 1" "got $got want $want" eq "$got" "$want"
ab press ArrowDown >/dev/null 2>&1
ab press ArrowDown >/dev/null 2>&1
ab wait 300 >/dev/null 2>&1
want="$(ev "return $(ROW_TOP "$R3")")"
got="$(ev "return ${PLATE_Y}")"
check "AC-1 keyboard to row 3: plate sits on row 3" "got $got want $want" eq "$got" "$want"
got="$(ev "return document.querySelectorAll('${PLATE_SEL}').length + '|' + (window.__plate0 === ${PLATE})")"
check "AC-1 still one plate node, the same one" "got $got" eq "$got" "1|true"
ab screenshot "$SHOTS_DIR/plate-1440-focus.png" >/dev/null 2>&1

# Hover row 1 while row 3 holds focus: pointer wins; pointer leaves: plate returns to the focused row.
ab hover "$R1" >/dev/null 2>&1
ab wait 250 >/dev/null 2>&1
want="$(ev "return $(ROW_TOP "$R1")")"
got="$(ev "return ${PLATE_Y}")"
check "pointer after keyboard: plate follows the pointer" "got $got want $want" eq "$got" "$want"
ab mouse move 20 20 >/dev/null 2>&1
ab wait 250 >/dev/null 2>&1
want="$(ev "return $(ROW_TOP "$R3")")"
got="$(ev "return ${PLATE_Y}")"
check "pointer leaves: plate returns to the focused row" "got $got want $want" eq "$got" "$want"
ab press Tab >/dev/null 2>&1
ab press Tab >/dev/null 2>&1
got="$(ev "return ${PLATE}.hasAttribute('data-shown')")"
check "focus leaves the list: plate hides" "got $got" eq "$got" "false"

# AC-5: the CLS of this keyboard and pointer pass is 0; the hover pass is checked above.
got="$(ev "return window.__cls")"
check "AC-5 CLS contribution is 0" "got $got" eq "$got" 0

# #177: no pane at any width (the reference index has none); rows stay plain links; no horizontal scroll.
for w in 1199 1440; do
  at_width "$w" 900
  got="$(ev "return document.querySelectorAll('[data-preview], [data-preview-cover]').length + '|' + document.querySelectorAll('main a[href^=\"/series/\"]').length + '|' + (document.documentElement.scrollWidth <= window.innerWidth)")"
  check "#177 ${w}px: no preview pane, no series link in main, no horizontal scroll" "got $got" eq "$got" "0|0|true"
done
got="$(ev "return [...document.querySelectorAll('[data-index-row]')].every((a) => a.tagName === 'A' && a.getAttribute('href').startsWith('/writing/'))")"
check "AC-3 rows are plain links" "got $got" eq "$got" true

# AC-4: reduced motion zeroes the plate duration, so the plate jumps.
at_width 1440 900 light reduced-motion
ab hover "$R1" >/dev/null 2>&1
ab wait 100 >/dev/null 2>&1
ab hover "$R3" >/dev/null 2>&1
want="$(ev "return $(ROW_TOP "$R3")")"
got="$(ev "const s = getComputedStyle(${PLATE}); return [parseFloat(s.transitionDuration), new DOMMatrix(s.transform).m42].join('|')")"
check "AC-4 reduced motion: no transition, plate already on row 3" "got $got" eq "$got" "0|$want"

# Phone: no hover, no pane, no plate shown; rows still links.
at_width 375 812
got="$(ev "return document.querySelectorAll('[data-preview]').length + '|' + ${PLATE}.hasAttribute('data-shown')")"
check "375px: no pane, plate hidden" "got $got" eq "$got" "0|false"
ab screenshot "$SHOTS_DIR/plate-375.png" >/dev/null 2>&1

[ "$failed" = 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit "$failed"
