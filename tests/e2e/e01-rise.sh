#!/usr/bin/env bash
# E01 rise on enter (#25): rows entirely below the fold rise 10px + fade over 200ms on the site ease, 40ms apart in DOM
# order, once; rows visible at first paint never animate (CLS 0, LCP element at opacity 1, server HTML is the end
# state); Tab onto a hidden row shows it in the same frame; reduced motion leaves rows static; the highlight plate
# still lines up with a row after its rise. GSAP is JS-driven (getAnimations() is empty), so a rAF sampler reads the
# computed transform and opacity.
# Needs a dev server with the index fixtures (/lab/rise is the dev-only 40-row harness, index-list.tsx unchanged):
#   CONTENT_DIR=tests/fixtures/index-content npm run dev -- -p 3102
# Env: BASE_URL (default http://localhost:3102), SHOTS_DIR (default results/e01/shots).
# No -e: every check prints PASS/FAIL. Each eval is an async IIFE (own scope; `await` and `return` allowed).
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3102}"
SHOTS_DIR="${SHOTS_DIR:-results/e01/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e01-rise-$$)"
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

open_lab() { # open_lab <w> <h> [media flags...]: about:blank first, then the page; the first compile can abort the open
  local w="$1" h="$2"
  shift 2
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$w" "$h" >/dev/null 2>&1
  ab set media light "$@" >/dev/null 2>&1
  ab open "$BASE_URL/lab/rise" >/dev/null 2>&1 || ab open "$BASE_URL/lab/rise" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait "[data-index-row]" >/dev/null 2>&1
}

# The rise sits on the row link itself: a transformed wrapper would become its offsetParent and break the plate.
# Page-side helpers: wait until the motion runtime has hidden the below-fold rows,
# the row lists, and a cubic-bezier solver for the site curve.
HELPERS="
const rows = () => [...document.querySelectorAll('[data-index-row]')];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ty = (el) => new DOMMatrix(getComputedStyle(el).transform).m42;
const bezier = (p) => { const [x1, y1, x2, y2] = [0.23, 1, 0.32, 1]; let lo = 0, hi = 1, t = p;
  const bx = (s) => 3 * x1 * s * (1 - s) ** 2 + 3 * x2 * s * s * (1 - s) + s ** 3;
  for (let i = 0; i < 40; i++) { t = (lo + hi) / 2; if (bx(t) < p) lo = t; else hi = t; }
  return 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3; };
const unbezier = (v) => { let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (bezier(m) < v) lo = m; else hi = m; } return lo; };
const ready = async () => { for (let i = 0; i < 60; i++) { if ((rows().at(-1)).style.opacity === '0') return true; await sleep(100); } return false; };
"

# ---- Wide: first paint, rise timings, once, plate -----------------------------------------------------------------
open_lab 1280 800
got="$(ev "$HELPERS
return await ready()")"
check "motion runtime hid the rows below the fold" "got $got" eq "$got" true
got="$(ev "$HELPERS
const vh = innerHeight;
return rows().map((a) => [a.getBoundingClientRect().top < vh, (a).style.opacity === '0']).every(([seen, hidden]) => seen !== hidden)")"
check "AC-2 rows visible at first paint have no from state, rows entirely below have one" "got $got" eq "$got" true
got="$(ev "$HELPERS
const out = []; for (let i = 0; i < 30; i++) { out.push(rows().filter((a) => a.getBoundingClientRect().top < innerHeight).some((a) => (a).style.opacity !== '' || (a).style.transform !== '')); await new Promise(requestAnimationFrame); }
return out.some(Boolean)")"
check "AC-2 rows in view stay untouched for 30 frames" "got $got" eq "$got" false
got="$(ev "const html = await (await fetch(location.href)).text(); return /opacity:\s*0/.test(html.slice(html.indexOf('<main')))")"
check "AC-2 server HTML is the end state (no opacity 0 in the markup)" "got $got" eq "$got" false
got="$(ev "$HELPERS
const lcp = await new Promise((res) => { new PerformanceObserver((l) => res(l.getEntries().at(-1))).observe({ type: 'largest-contentful-paint', buffered: true }); setTimeout(() => res(null), 1500); });
const el = lcp && lcp.element;
return el ? getComputedStyle(el).opacity + '|' + (el.closest('[style*=\"opacity\"]') ? 'under-styled' : 'clean') : 'none'")"
check "AC-2 LCP element is at opacity 1 and not under a hidden row" "got $got" eq "$got" "1|clean"

# Sample the first rows that rise: scroll so several enter in one go, sample every frame for 1.2s. Under load a dev-mode
# stall can leave fewer than 2 rows with an in-flight frame; the page is reopened and sampled again, up to 3 times (#222).
for attempt in 1 2 3; do
[ "$attempt" -gt 1 ] && { open_lab 1280 800; ev "$HELPERS
return await ready()" >/dev/null; }
got="$(ev "$HELPERS
const hidden = rows().filter((a) => (a).style.opacity === '0').slice(0, 4);
const log = hidden.map(() => []);
let stop = false; const t0 = performance.now();
const loop = () => { const t = performance.now() - t0; hidden.forEach((a, i) => log[i].push([t, +getComputedStyle(a).opacity, ty(a)])); if (!stop) requestAnimationFrame(loop); };
requestAnimationFrame(loop);
scrollTo(0, 400);
await sleep(1400); stop = true;
// Dev-mode frames hitch when rows first paint, so a row's start is recovered from its samples: t - 200 * (time fraction
// the site curve needs to reach the sampled opacity), averaged over the in-flight samples.
const res = log.map((l, i) => { const mid = l.filter((s) => s[1] > 0.05 && s[1] < 0.95);
  const start = mid.reduce((n, s) => n + s[0] - 200 * unbezier(s[1]), 0) / mid.length;
  const end = (l.find((s) => s[1] >= 0.999 && s[2] === 0) || [NaN])[0];
  return { i, start, end, spread: Math.max(...mid.map((s) => s[0] - 200 * unbezier(s[1]))) - Math.min(...mid.map((s) => s[0] - 200 * unbezier(s[1]))), samples: mid.length, dev: Math.max(...mid.map((s) => Math.abs(s[2] - 10 * (1 - s[1])))), top: l[0][0] }; });
window.__res = res.filter((r) => r.samples >= 2); // a row with no in-flight frame (a dev-mode hitch) cannot be timed
return JSON.stringify(res.map((r) => ({ start: Math.round(r.start), end: Math.round(r.end), samples: r.samples, spread: Math.round(r.spread), dev: +r.dev.toFixed(1) })))")"
echo "sampled rows: $got"
[ "$(ev "return window.__res.filter((r) => r.samples >= 3).length")" -ge 2 ] 2>/dev/null && break
done
ev_dur() { local o; o="$(ev "return window.__res.length >= 2 && window.__res.every((r) => r.end - r.start >= 140 && r.end - r.start <= 280)")"; grep -q true <<<"$o"; }
check "AC-1 every row finishes 200ms after its start (+-80ms)" "$got" ev_dur
ev_path() { local o; o="$(ev "return window.__res.length >= 2 && window.__res.every((r) => r.dev < 2)")"; grep -q true <<<"$o"; }
check "AC-1 translateY travels 10px to 0 with opacity (<= 2px off the curve in every sample)" "$got" ev_path
ev_stagger() { local o; o="$(ev "const s = window.__res; return s.length >= 2 && s.slice(1).every((r, k) => { const d = (r.start - s[k].start) / (r.i - s[k].i); return d >= 25 && d <= 60; })")"; grep -q true <<<"$o"; }
check "AC-1 rows start 40ms apart in DOM order (25..60ms)" "$got" ev_stagger
ev_ease() { local o; o="$(ev "const m = window.__res.filter((r) => r.samples >= 3); return m.length >= 2 && m.every((r) => r.spread < 40)")"; grep -q true <<<"$o"; }
check "AC-1 opacity follows the site curve: one start time fits every in-flight sample (spread < 40ms)" "$got" ev_ease
got="$(ev "$HELPERS
return rows().filter((a) => a.getBoundingClientRect().top < innerHeight - 100).every((a) => getComputedStyle(a).opacity === '1')")"
check "AC-1 every row well inside the viewport has risen" "got $got" eq "$got" true
got="$(ev "$HELPERS
const w = (rows().filter((a) => a.getBoundingClientRect().top < 0).at(-1)); return w.getAttribute('style') === null || w.getAttribute('style') === ''")"
check "AC-1 finished row keeps no inline styles (clearProps)" "got $got" eq "$got" true
# Once: scroll back to the top and down again; a risen row must not hide again.
got="$(ev "$HELPERS
scrollTo(0, 0); await sleep(500); scrollTo(0, 400); await sleep(100);
const up = rows().filter((a) => a.getBoundingClientRect().top < innerHeight - 60 && a.getBoundingClientRect().top > 0).slice(-4);
return up.every((a) => getComputedStyle(a).opacity === '1')")"
check "AC-1 once: rows that rose do not hide or rise again" "got $got" eq "$got" true

# Re-render (a hover updates the list state) and scroll back and forth: rows that rose stay risen, none re-hides.
got="$(ev "$HELPERS
const risen = rows().filter((a) => !a.getAttribute('style'));
rows()[0].dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' })); await sleep(200);
scrollTo(0, 0); await sleep(400); scrollTo(0, 400); await sleep(200);
return risen.length + '|' + risen.filter((a) => a.getAttribute('style')).length")"
check "AC-1 once: after a re-render and a scroll back up no risen row is hidden again" "got $got" eq "$(echo "$got" | awk -F'|' '{print ($1 > 20) ? $2 : "too-few-rows"}')" 0

# Plate: hover a row after the rise; the plate sits on its offsetTop, and a hover during a rise still moves it.
got="$(ev "$HELPERS
scrollTo(0, 0); await sleep(300);
const row = rows()[30]; const w = (row);
scrollTo(0, 1000); await sleep(1200);
const plate = document.querySelector('[data-plate]');
row.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
await sleep(300);
const want = row.offsetTop, got = new DOMMatrix(getComputedStyle(plate).transform).m42;
return want + '|' + got + '|' + Math.round(w.getBoundingClientRect().top - row.getBoundingClientRect().top)")"
check "plate sits on the row's offsetTop after a rise" "got $got" eq "$got" "$(echo "$got" | awk -F'|' '{print $1"|"$1"|0"}')"
ab screenshot "$SHOTS_DIR/rise-1280-after.png" >/dev/null 2>&1

# A jump to the bottom (End key, anchor) brings a screenful in at once: staggered 40ms for the first ten, all risen < 1s.
open_lab 1280 800
ev "$HELPERS
return await ready()" >/dev/null
got="$(ev "$HELPERS
scrollTo(0, 99999); await sleep(1000);
return rows().filter((a) => a.getBoundingClientRect().bottom > 0).every((a) => getComputedStyle(a).opacity === '1' && ty(a) === 0)")"
check "AC-1 a jump to the bottom: every row in view has risen within 1s" "got $got" eq "$got" true

# Plate during a rise: a hover that lands mid-rise still moves the plate, and it ends on the row's offsetTop.
open_lab 1280 800
ev "$HELPERS
return await ready()" >/dev/null
got="$(ev "$HELPERS
document.documentElement.style.pointerEvents = 'none'; // the real cursor must not hover another row while the page scrolls
const row = rows().find((a) => (a).style.opacity === '0'); scrollTo(0, 400); for (let i = 0; i < 90 && getComputedStyle(row).opacity === '0'; i++) await new Promise(requestAnimationFrame);
const mid = getComputedStyle((row)).opacity;
row.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
await sleep(450);
const plate = document.querySelector('[data-plate]');
return (mid > 0 && mid < 1 ? 'mid' : 'not-mid:' + mid) + '|' + (row.offsetTop === new DOMMatrix(getComputedStyle(plate).transform).m42)")"
check "plate follows a hover that lands mid-rise and ends on the row" "got $got" eq "$got" "mid|true"

# ---- #148: the window grows taller after load. The page can no longer scroll, so rows now in view must show on their
# own (resize handler / ScrollTrigger refresh), within 600ms of the resize, and stay shown when the window shrinks back.
open_lab 1280 800
ev "$HELPERS
return await ready()" >/dev/null
ab set viewport 1280 2200 >/dev/null 2>&1
got="$(ev "$HELPERS
const t0 = performance.now(); let n = 99;
while (performance.now() - t0 < 600) { n = rows().filter((a) => a.getBoundingClientRect().top < innerHeight && getComputedStyle(a).opacity !== '1').length; if (n === 0) break; await sleep(25); }
return n + '|' + (document.documentElement.scrollHeight <= innerHeight)")"
check "#148 window grown to 1280x2200: every row in view is at opacity 1 within 600ms (page cannot scroll)" "hidden|noscroll $got" eq "$got" "0|true"
got="$(ev "$HELPERS
await sleep(600); return rows().filter((a) => a.style.opacity === '0' || a.style.transform !== '').length")"
check "#148 grown window: no row keeps an inline from state after 1s" "got $got" eq "$got" 0
ab screenshot "$SHOTS_DIR/rise-1280x2200-grown.png" >/dev/null 2>&1
ab set viewport 1280 800 >/dev/null 2>&1
got="$(ev "$HELPERS
await sleep(700); return rows().every((a) => getComputedStyle(a).opacity === '1')")"
check "#148 window shrunk back: risen rows stay at opacity 1" "got $got" eq "$got" true

# ---- #149: print and "Save as PDF" never scroll, so below-fold rows must print at their end state.
open_lab 1280 800
ev "$HELPERS
return await ready()" >/dev/null
mkdir -p "$SHOTS_DIR"
ab pdf "$SHOTS_DIR/rise-print.pdf" >/dev/null 2>&1
printed="$(pdftotext "$SHOTS_DIR/rise-print.pdf" - 2>/dev/null | grep -c 'Row [0-9]*: a long enough title')"
check "#149 print: all 40 rows are in the PDF although the page never scrolled" "got $printed rows" eq "$printed" 40

# ---- AC-4: Tab onto a row below the fold ---------------------------------------------------------------------------
open_lab 1280 800
ev "$HELPERS
return await ready()" >/dev/null
ab press Tab >/dev/null 2>&1 # skip link
got="$(ev "$HELPERS
window.__f = null;
document.addEventListener('focusin', (e) => { const a = e.target.closest('[data-index-row]'); if (a) window.__f = [a.dataset.indexRow, getComputedStyle(a).opacity, ty(a)].join('|'); });
const hidden = rows().find((a) => (a).style.opacity === '0'); hidden.focus({ preventScroll: true });
return window.__f + '|' + hidden.dataset.indexRow")"
check "AC-4 focus on a hidden row: opacity 1 and no offset in the focus event itself" "got $got" eq "$(echo "$got" | awk -F'|' '{print ($1 != "" && $1 == $4) ? $2"|"$3 : "wrong-row"}')" "1|0"
got="$(ev "$HELPERS
const a = rows().find((x) => document.activeElement === x); const frames = []; for (let i = 0; i < 6; i++) { frames.push(getComputedStyle(a).opacity); await new Promise(requestAnimationFrame); } return frames.every((o) => o === '1')")"
check "AC-4 the focused row stays at opacity 1 in later frames (no re-hide, no re-rise)" "got $got" eq "$got" true
# A real Tab walk: from the last visible row, Tab to the next hidden one.
open_lab 1280 800
ev "$HELPERS
return await ready()" >/dev/null
got="$(ev "$HELPERS
const hidden = rows().filter((a) => (a).style.opacity === '0'); const prev = rows()[rows().indexOf(hidden[0]) - 1]; prev.focus({ preventScroll: true }); return hidden[0].dataset.indexRow")"
ab press Tab >/dev/null 2>&1
want="$got"
got="$(ev "$HELPERS
const a = document.activeElement; return (a.dataset.indexRow || 'none') + '|' + getComputedStyle(a).opacity")"
check "AC-4 Tab onto the first hidden row: it is focused and at opacity 1" "got $got want $want|1" eq "$got" "$want|1"
ab screenshot "$SHOTS_DIR/rise-1280-tab.png" >/dev/null 2>&1

# ---- AC-3: reduced motion ------------------------------------------------------------------------------------------
open_lab 1280 800 reduced-motion
got="$(ev "$HELPERS
await sleep(2500); scrollTo(0, 400); await sleep(300);
return rows().every((a) => (a).getAttribute('style') === null || (a).getAttribute('style') === '') + '|' + rows().every((a) => getComputedStyle(a).opacity === '1')")"
check "AC-3 reduced motion: no from state on any row, all at opacity 1 while scrolling" "got $got" eq "$got" "true|true"

# ---- Phone ---------------------------------------------------------------------------------------------------------
open_lab 375 812
got="$(ev "$HELPERS
return await ready()")"
check "375px: rows below the fold hidden by the runtime" "got $got" eq "$got" true
got="$(ev "return window.__cls === undefined ? 'n/a' : window.__cls")"
ab screenshot "$SHOTS_DIR/rise-375-before.png" >/dev/null 2>&1
ev "scrollTo(0, 300); return 1" >/dev/null
ab wait 250 >/dev/null 2>&1
ab screenshot "$SHOTS_DIR/rise-375-mid.png" >/dev/null 2>&1
ab wait 900 >/dev/null 2>&1
ab screenshot "$SHOTS_DIR/rise-375.png" >/dev/null 2>&1

[ "$failed" = 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit "$failed"
