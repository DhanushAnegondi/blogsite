#!/usr/bin/env bash
# E01 highlight plate and preview pane flow (#22): one plate node moved by transform (180ms on --ease) for hover and
# keyboard focus, preview follows (cover stub 280x350, title, date, series link, summary), no pane under 1200px,
# plate jumps under reduced motion, CLS 0, plate starts < 400ms after hover, meta sits <= 8px from the title.
# Needs a dev server on the index fixtures:
#   CONTENT_DIR=tests/fixtures/index-content npm run dev -- -p 3101
# Env: BASE_URL (default http://localhost:3101), SHOTS_DIR (default results/e01/shots).
# No -e: every check prints PASS/FAIL. Each eval is an async IIFE (own scope; `await` and `return` allowed).
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e01/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e01-plate)"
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
PLATE="document.querySelector('[data-plate]')"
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
    const p = document.querySelector('[data-plate]');
    if (p && getComputedStyle(p).transform !== 'none' && p.hasAttribute('data-shown')) window.__lag.push(performance.now() - t0);
    else if (performance.now() - t0 < 1000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}, true);
window.__plate0 = document.querySelector('[data-plate]');
return 'ok';
"

# Wide: AC-1, AC-2, AC-5 and the UX laws.
at_width 1440 900 || { echo "FAIL open $BASE_URL/: navigation failed"; exit 1; }
ev "$PROBES" >/dev/null
got="$(ev "return document.querySelectorAll('[data-plate]').length")"
check "AC-1 exactly one plate node" "got $got" eq "$got" 1
got="$(ev "return document.querySelectorAll('[data-preview-sticker]').length")"
check "Von Restorff: no sticker at rest" "got $got" eq "$got" 0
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
check "plate is as tall as the 44px row" "got $got" eq "$got" 44
got="$(ev "const z = getComputedStyle(${PLATE}).zIndex, t = document.querySelector('$R2 span.block').getBoundingClientRect(); const e = document.elementFromPoint(t.x + 4, t.y + t.height / 2); return z + '|' + (e && e.closest('[data-index-row]') ? 'row' : 'other')")"
check "plate sits behind the row text" "got $got" eq "$got" "-10|row"

# AC-2: preview follows row 2.
got="$(ev "const p = document.querySelector('[data-preview]'); return p ? p.innerText.replace(/\\s+/g, ' ').trim() : 'none'")"
check "AC-2 preview shows title, series, date, summary of row 2" "got $got" eq "$got" "Pipelines · 10 Nov 2026 Batch loads at four thousand rows a second Summary of batch-loads."
got="$(ev "return document.querySelector('[data-preview] a').getAttribute('href')")"
check "AC-2 series line links to /series/pipelines" "got $got" eq "$got" /series/pipelines
got="$(ev "const a = document.querySelector('[data-preview] a'), r = a.getBoundingClientRect(); let n = 0; for (let i = 0; i < Math.ceil(r.height); i++) { const e = document.elementFromPoint(r.x + r.width / 2, r.y + i + 0.5); if (e && a.contains(e)) n++; } return n + '|' + Math.round(document.querySelector('[data-preview-meta]').getBoundingClientRect().height)")"
check "#144 series link answers to the pointer on all 44px rows and the meta line stays 16px tall" "got $got" eq "$got" "44|16"
got="$(ev "const a = document.querySelector('[data-preview] a'), r = a.getBoundingClientRect(), mx = r.x + r.width / 2, my = r.y + r.height / 2; let right = 0; for (let y = r.y + 2; y < r.bottom - 2; y++) { const e = document.elementFromPoint(r.right - 1, y); if (e && a.contains(e)) right++; } return [[mx, r.y + 1], [mx, r.bottom - 1], [r.x + 1, my], [r.right - 1, my]].map(([x, y]) => { const e = document.elementFromPoint(x, y); return e && a.contains(e) ? 1 : 0 }).join('') + '|' + right")"
check "#157 series link hit test returns the link at its four edges and down its right edge (the date span sits there)" "got $got" eq "$got" "1111|40"
got="$(ev "const b = document.querySelector('[data-preview-cover]').getBoundingClientRect(); return b.width + 'x' + b.height")"
check "AC-5 cover box is 280x350" "got $got" eq "$got" 280x350
got="$(ev "return document.querySelectorAll('[data-preview-sticker]').length")"
check "AC-2 corner sticker shows while the row is hovered" "got $got" eq "$got" 1
got="$(ev "const m = document.querySelector('[data-preview-meta]').getBoundingClientRect(), t = document.querySelector('[data-preview] h2').getBoundingClientRect(); return Math.abs(t.top - m.bottom)")"
check "Proximity: meta is <= 8px from the title" "got $got" le "$got" 8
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
got="$(ev "return document.querySelector('[data-preview] h2').textContent")"
check "AC-2 preview text matches row 3" "got $got" eq "$got" "Idempotent loads"
got="$(ev "return document.querySelectorAll('[data-plate]').length + '|' + (window.__plate0 === ${PLATE})")"
check "AC-1 still one plate node, the same one" "got $got" eq "$got" "1|true"
got="$(ev "return document.querySelectorAll('[data-preview-sticker]').length")"
check "sticker shows for the focused row" "got $got" eq "$got" 1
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
got="$(ev "return ${PLATE}.hasAttribute('data-shown') + '|' + document.querySelector('[data-preview] h2').textContent")"
check "focus leaves the list: plate hides, preview keeps the last Article" "got $got" eq "$got" "false|Idempotent loads"

# AC-5: the CLS of this keyboard and pointer pass (focus, pane swaps) is 0; the hover pass is checked above.
got="$(ev "return window.__cls")"
check "AC-5 CLS contribution is 0" "got $got" eq "$got" 0

# AC-3: 1199px has no pane at all (not just hidden); 1200px has it.
at_width 1199 900
got="$(ev "return document.querySelectorAll('[data-preview], [data-preview-cover]').length + '|' + document.querySelectorAll('main a[href^=\"/series/\"]').length")"
check "AC-3 1199px: no preview pane in the DOM" "got $got" eq "$got" "0|0"
got="$(ev "return [...document.querySelectorAll('[data-index-row]')].every((a) => a.tagName === 'A' && a.getAttribute('href').startsWith('/writing/'))")"
check "AC-3 1199px: rows are plain links" "got $got" eq "$got" true
at_width 1200 900
got="$(ev "return document.querySelectorAll('[data-preview]').length + '|' + (document.documentElement.scrollWidth === document.documentElement.clientWidth)")"
check "AC-3 1200px: pane present, no horizontal scroll" "got $got" eq "$got" "1|true"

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
