#!/usr/bin/env bash
# E02 article dock (#54): AC-1 at 375 the four buttons read Top, In this post, Dark mode (the theme control), Search, the box is
# centred and 16px above the bottom, every button is 44x44; AC-2 a tap on In this post opens the list in 400ms (the panel
# height settles 380-440ms after the tap), a tap on item 3 lands its heading at --anchor-offset (Lenis running: the check that
# catches a jump cancelled by the close), collapses the list and puts focus back on In this post; AC-3 Esc closes the list and
# focus is on In this post; AC-4 html[data-palette=open] hides the dock; AC-5 dark #222222 / #3a3a3a; AC-90 real wheel over the
# open list scrolls the list and not the page, the page holds a scroll lock while it is open and releases it on close, and a
# resize past 1280 (the slot hides) releases it too. Plus: 1279 shows the dock and 1280 does not, reduced motion opens with no
# animation, Top works under reduced motion and with the Lenis chunk blocked, the focus ring shows on the dark dock in both
# themes, the dock leaves the last article link uncovered, zero console errors.
# Needs a PRODUCTION server on the fixtures, started from the worktree root:
#   CONTENT_DIR=tests/fixtures/content npm run build && CONTENT_DIR=tests/fixtures/content npx next start -p 3102
# Env: BASE_URL (default http://localhost:3102), SHOTS_DIR (default results/e02/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3102}"
SHOTS_DIR="${SHOTS_DIR:-results/e02/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e02-dock-$$)"
export AGENT_BROWSER_DEFAULT_TIMEOUT=8000 # a missing dock fails in seconds, not minutes
ARTICLE=/writing/uj1-fixture
failed=0
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
# Script as arguments or on stdin, run as an async IIFE (own scope; `await` and `return` allowed); one string result out.
ev() { { printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
ge() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a>=b)}'; }
le() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a<=b)}'; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

# Page-side helpers, prepended to every script that needs them.
read -r -d '' LIB <<'JS'
const dock = document.querySelector('[data-dock]');
const btn = (l) => dock && dock.querySelector('button[aria-label="' + l + '"]');
const trig = () => btn('In this post');
const panel = () => dock && dock.querySelector('[data-dock-panel]');
const list = () => dock && dock.querySelector('[data-dock-list]');
const frame = () => new Promise((r) => requestAnimationFrame(r));
const R = (n) => Math.round(n * 10) / 10;
JS
pg() { { printf '%s\n' "$LIB"; cat; } | ev; } # a script with the helpers, on stdin
wait_js() { ab wait --fn "(()=>{ $(printf '%s' "$LIB" | tr '\n' ' ') return ($1) })()" >/dev/null 2>&1; }
# The panel height has stopped moving between two polls (and is open).
panel_open() { wait_js "(()=>{const h=panel().getBoundingClientRect().height;const s=window.__ph;window.__ph=h;return h>50&&s!==undefined&&Math.abs(h-s)<0.01})()"; }
panel_closed() { wait_js "panel().getBoundingClientRect().height<1 && trig().getAttribute('aria-expanded')==='false'"; }

fresh() { # fresh <path> <width> <height> [media...]: a new page load, waiting until the dock has hydrated its four buttons
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" "$3" >/dev/null 2>&1
  local path="$1"
  shift 3
  ab set media "${@:-light}" >/dev/null 2>&1
  ab console --clear >/dev/null 2>&1
  ab errors --clear >/dev/null 2>&1
  ab open "$BASE_URL$path" >/dev/null 2>&1 || ab open "$BASE_URL$path" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  wait_js "dock && dock.querySelectorAll('button').length === 4"
}
lenis_up() { ab wait --fn "document.documentElement.classList.contains('lenis')" >/dev/null 2>&1; }
console_errors() {
  local c e
  c="$(ab console 2>/dev/null | grep -c '^\[error\]')"
  e="$(ab errors --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{process.stdout.write(String(JSON.parse(s).data.errors.length))}catch(e){process.stdout.write('0')}})")"
  echo $((c + e))
}

# --- preflight --------------------------------------------------------------------------------------------------------
code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL$ARTICLE")"
if [ "$code" != 200 ]; then echo "FAIL preflight: $BASE_URL$ARTICLE answers $code. Build and start on CONTENT_DIR=tests/fixtures/content (header of this file)."; exit 1; fi
echo "PASS preflight: $BASE_URL$ARTICLE answers 200"

# --- AC-1: order, position, size at 375 ----------------------------------------------------------------------------------------
fresh "$ARTICLE" 375 812
check "AC-1 the dock mounts four buttons" "" eq "$(ev "return document.querySelectorAll('[data-dock] button').length")" 4
check "AC-1 order Top, In this post, Dark mode, Search" "" eq "$(pg <<'JS'
return [...dock.querySelectorAll('button')].sort((a, b) => a.getBoundingClientRect().left - b.getBoundingClientRect().left).map((b) => b.getAttribute('aria-label')).join('|');
JS
)" "Top|In this post|Dark mode|Search"
geom="$(pg <<'JS'
const r = dock.getBoundingClientRect();
return 'cx=' + R(r.left + r.width / 2) + ' gap=' + R(innerHeight - r.bottom) + ' main=' + R(document.querySelector('main').getBoundingClientRect().left + document.querySelector('main').getBoundingClientRect().width / 2);
JS
)"
check "AC-1 centred on the viewport" "$geom" eq "$(pg <<'JS'
const r = dock.getBoundingClientRect(), m = document.querySelector('main').getBoundingClientRect();
return Math.abs(r.left + r.width / 2 - (m.left + m.width / 2)) <= 1 ? 'ok' : 'off';
JS
)" ok
check "AC-1 16px above the bottom" "$geom" eq "$(pg <<'JS'
return Math.abs(innerHeight - dock.getBoundingClientRect().bottom - 16) <= 1 ? 'ok' : 'off';
JS
)" ok
check "AC-1 every button is at least 44x44" "" eq "$(pg <<'JS'
return [...dock.querySelectorAll('button')].every((b) => { const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44; }) ? 'ok' : 'small';
JS
)" ok

check "AC-1 closed: the panel is 0 tall and clips its list (no list text over the buttons)" "" eq "$(pg <<'JS'
return panel().getBoundingClientRect().height === 0 && getComputedStyle(panel()).overflow === 'hidden' ? 'ok' : 'leaks';
JS
)" ok

# --- AC-2: open in 400ms, pick item 3 ----------------------------------------------------------------------------------------------
lenis_up
timing="$(pg <<'JS'
const p = panel(), t = trig();
const h = () => p.getBoundingClientRect().height;
const t0 = performance.now();
t.click();
const s = [];
while (performance.now() - t0 < 900) { await frame(); s.push([performance.now() - t0, h()]); }
const final = s[s.length - 1][1];
let settle = 0;
for (const [at, v] of s) if (Math.abs(v - final) > 0.001) settle = at;
return t.getAttribute('aria-expanded') + ' ' + Math.round(final) + ' ' + Math.round(settle);
JS
)"
check "AC-2 the panel opens and settles 380-440ms after the tap" "expanded height settle: $timing" eq "$(printf '%s' "$timing" | awk '{print ($1=="true" && $2>100 && $3>=380 && $3<=440) ? "ok" : "off"}')" ok
check "AC-2 list rows are 44px tall and h3 sits deeper than h2" "" eq "$(pg <<'JS'
const a = [...list().querySelectorAll('a')];
const pad = (d) => parseFloat(getComputedStyle(a.find((x) => x.dataset.depth === String(d))).paddingLeft);
return a.length >= 3 && a.every((x) => x.getBoundingClientRect().height >= 44) && pad(3) > pad(2) ? 'ok' : 'off';
JS
)" ok
ab screenshot "$SHOTS_DIR/dock-ours-open.png" >/dev/null 2>&1
target="$(pg <<'JS'
const a = list().querySelectorAll('a')[2];
return a.dataset.id;
JS
)"
ab click '[data-dock] [data-dock-list] a:nth-of-type(3)' >/dev/null 2>&1
landed() { wait_js "(()=>{const e=document.getElementById('$target');return !!e && Math.abs(e.getBoundingClientRect().top - parseFloat(getComputedStyle(e).scrollMarginTop)) <= 2})()"; }
check "AC-2 item 3 lands its heading at --anchor-offset (+-2)" "target $target" landed
check "AC-2 the landing holds two frames later (no cancelled or overshooting jump)" "" eq "$(pg <<'JS'
const e = document.getElementById(location.hash.slice(1) || 'none');
await frame(); await frame();
return e && Math.abs(e.getBoundingClientRect().top - parseFloat(getComputedStyle(e).scrollMarginTop)) <= 2 ? 'ok' : 'off';
JS
)" ok
check "AC-2 the list collapsed, focus is on In this post, the hash names the heading" "" eq "$(pg <<'JS'
return trig().getAttribute('aria-expanded') + '|' + (document.activeElement === trig()) + '|' + location.hash.slice(1);
JS
)" "false|true|$target"
check "AC-2 the page is not locked after the pick" "" eq "$(ev "return document.documentElement.style.overflow === '' ? 'ok' : 'locked'")" ok

# --- AC-3: Esc in the list ---------------------------------------------------------------------------------------------------------
fresh "$ARTICLE" 375 812
ab click '[data-dock] button[aria-label="In this post"]' >/dev/null 2>&1
wait_js "trig().getAttribute('aria-expanded')==='true'"
ev "document.querySelector('[data-dock] [data-dock-list] a').focus(); return 'focused'" >/dev/null
ab press Escape >/dev/null 2>&1
panel_closed
check "AC-3 Esc closes the list and focus is on In this post" "" eq "$(pg <<'JS'
return trig().getAttribute('aria-expanded') + '|' + (document.activeElement === trig());
JS
)" "false|true"
check "AC-3 the closed list is out of the tab order (inert)" "" eq "$(pg <<'JS'
return panel().inert ? 'ok' : 'tabbable';
JS
)" ok

# --- AC-4: palette open hides the dock -------------------------------------------------------------------------------------------
check "AC-4 data-palette=open hides the dock, removing it shows it again" "" eq "$(pg <<'JS'
const shown = () => dock.getClientRects().length;
const before = shown();
document.documentElement.dataset.palette = 'open';
const hidden = shown();
delete document.documentElement.dataset.palette;
return before > 0 && hidden === 0 && shown() > 0 ? 'ok' : before + '|' + hidden + '|' + shown();
JS
)" ok

# --- AC-5: colours in both themes --------------------------------------------------------------------------------------------------
check "AC-5 light: dock rgb(25, 25, 25), line rgb(42, 42, 42)" "" eq "$(pg <<'JS'
const c = getComputedStyle(dock);
return c.backgroundColor + '|' + c.borderTopColor;
JS
)" "rgb(25, 25, 25)|rgb(42, 42, 42)"
fresh "$ARTICLE" 375 812 dark
check "AC-5 dark: dock rgb(34, 34, 34), line rgb(58, 58, 58)" "" eq "$(pg <<'JS'
const c = getComputedStyle(dock);
return c.backgroundColor + '|' + c.borderTopColor;
JS
)" "rgb(34, 34, 34)|rgb(58, 58, 58)"

# --- AC-90: wheel over the open list, scroll lock, release ------------------------------------------------------------------------
fresh "$ARTICLE" 375 400
lenis_up
ab eval "window.scrollTo(0, 500)" >/dev/null 2>&1
ab wait --fn "Math.round(scrollY) === 500" >/dev/null 2>&1
ab click '[data-dock] button[aria-label="In this post"]' >/dev/null 2>&1
wait_js "trig().getAttribute('aria-expanded')==='true'"
ev "window.__ph = undefined; return 'reset'" >/dev/null
panel_open
check "AC-90 the list overflows its 60dvh box, has data-lenis-prevent and the page holds overflow hidden" "" eq "$(pg <<'JS'
const l = list();
return (l.scrollHeight > l.clientHeight) + '|' + l.hasAttribute('data-lenis-prevent') + '|' + document.documentElement.style.overflow;
JS
)" "true|true|hidden"
box="$(pg <<'JS'
const r = list().getBoundingClientRect();
return Math.round(r.left + r.width / 2) + ' ' + Math.round(r.top + r.height / 2);
JS
)"
# shellcheck disable=SC2086
ab mouse move $box >/dev/null 2>&1
ab mouse wheel 120 >/dev/null 2>&1
wait_js "list().scrollTop > 0"
check "AC-90 a wheel over the list scrolls the list and not the page" "" eq "$(pg <<'JS'
return (list().scrollTop > 0) + '|' + Math.round(scrollY);
JS
)" "true|500"
ab press Escape >/dev/null 2>&1
panel_closed
check "AC-90 Esc releases the lock (html overflow is empty)" "" eq "$(ev "return document.documentElement.style.overflow || 'free'")" free
ab mouse move 187 40 >/dev/null 2>&1
ab mouse wheel 300 >/dev/null 2>&1
ab wait --fn "scrollY > 500" >/dev/null 2>&1
check "AC-90 after the close a wheel over the page scrolls the page" "" eq "$(ev "return scrollY > 500 ? 'ok' : 'stuck ' + scrollY")" ok

# --- 1279 shows the dock, 1280 hides it and releases the lock --------------------------------------------------------------------
fresh "$ARTICLE" 1279 900
check "1279 the dock has a box" "" eq "$(ev "return document.querySelector('[data-dock]').getClientRects().length > 0 ? 'ok' : 'none'")" ok
ab click '[data-dock] button[aria-label="In this post"]' >/dev/null 2>&1
wait_js "trig().getAttribute('aria-expanded')==='true'"
ab set viewport 1280 900 >/dev/null 2>&1
ab wait --fn "document.querySelector('[data-dock]').getClientRects().length === 0" >/dev/null 2>&1
check "1280 the dock has no box (slot hidden)" "" eq "$(ev "return document.querySelector('[data-dock]').getClientRects().length === 0 ? 'ok' : 'shown'")" ok
check "1280 an open list was closed and the lock released by the resize" "" eq "$(pg <<'JS'
return trig().getAttribute('aria-expanded') + '|' + (document.documentElement.style.overflow || 'free');
JS
)" 'false|free'

# --- reduced motion: no animation on open, Top is instant --------------------------------------------------------------------------
fresh "$ARTICLE" 375 812 light reduced-motion
check "reduced motion: opening runs no animation and the panel is at full height within 2 frames" "" eq "$(pg <<'JS'
const p = panel(), t = trig();
t.click();
await frame(); await frame();
const early = p.getBoundingClientRect().height;
const running = document.getAnimations().filter((a) => a.playState === 'running').length;
await new Promise((r) => setTimeout(r, 700));
const final = p.getBoundingClientRect().height;
t.click();
return running === 0 && final > 100 && Math.abs(early - final) < 0.5 ? 'ok' : running + '|' + early + '|' + final;
JS
)" ok
ev "window.scrollTo(0, 2000); return 'scrolled'" >/dev/null
ab wait --fn "Math.round(scrollY) === 2000" >/dev/null 2>&1
check "reduced motion: Top is at scrollY 0 in the next frame" "" eq "$(pg <<'JS'
btn('Top').click();
await frame();
return Math.round(scrollY);
JS
)" 0

# --- Top with Lenis running (smooth) and with the Lenis chunk blocked ------------------------------------------------------------
fresh "$ARTICLE" 375 812
lenis_up
ev "window.scrollTo(0, 2000); return 'scrolled'" >/dev/null
ab wait --fn "Math.round(scrollY) === 2000" >/dev/null 2>&1
ab click '[data-dock] button[aria-label="Top"]' >/dev/null 2>&1
ab wait --fn "Math.round(scrollY) === 0" >/dev/null 2>&1
check "Top with Lenis running ends at scrollY 0" "" eq "$(ev "return Math.round(scrollY)")" 0
chunk="$(grep -l 'smoothWheel' .next/static/chunks/*.js 2>/dev/null | head -1)"
if [ -z "$chunk" ]; then
  echo "FAIL Top without the runtime: no .next/static/chunks file holds Lenis (run the script from the worktree root after a build)"; failed=1
else
  ab open about:blank >/dev/null 2>&1
  ab set viewport 375 812 >/dev/null 2>&1
  ab network route "**/_next/static/chunks/$(basename "$chunk")" --abort >/dev/null 2>&1
  ab open "$BASE_URL$ARTICLE" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  wait_js "dock && dock.querySelectorAll('button').length === 4"
  ev "window.scrollTo(0, 2000); return 'scrolled'" >/dev/null
  ab wait --fn "Math.round(scrollY) === 2000" >/dev/null 2>&1
  check "Top without the Lenis chunk: no Lenis, scrollY 0 in the next frame" "" eq "$(pg <<'JS'
const lenis = document.documentElement.classList.contains('lenis');
btn('Top').click();
await frame();
return lenis + '|' + Math.round(scrollY);
JS
)" "false|0"
  ab network unroute >/dev/null 2>&1
fi

# --- focus ring on the dock, both themes, and a hard load with the stored light theme --------------------------------------------
read -r -d '' RING <<'JS'
const s = document.activeElement;
const cs = getComputedStyle(s);
const lum = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map(Number).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
const bg = getComputedStyle(document.querySelector('[data-dock]')).backgroundColor;
return (s.closest('[data-dock]') ? 'dock ' : 'other ') + cs.outlineStyle + ' ' + cs.outlineWidth + ' ratio=' + ratio(cs.outlineColor, bg).toFixed(1);
JS
ring_ok() { # ring_ok <name> : shift+tab from the page start lands on the last control (Search in the dock)
  ab eval "document.activeElement && document.activeElement.blur(); window.scrollTo(0,0)" >/dev/null 2>&1
  ab press Shift+Tab >/dev/null 2>&1
  local got
  got="$(ev < <(printf '%s\n' "$RING"))"
  check "$1 focus ring: 2px solid, >= 3:1 against the dock" "$got" eq "$(printf '%s' "$got" | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{const m=s.match(/^dock solid 2px ratio=([\d.]+)/);process.stdout.write(m&&+m[1]>=3?'ok':'off')})")" ok
}
fresh "$ARTICLE" 375 812 light
ring_ok "light"
fresh "$ARTICLE" 375 812 dark
ring_ok "dark"
ab open about:blank >/dev/null 2>&1
ab set viewport 375 812 >/dev/null 2>&1
ab set media dark >/dev/null 2>&1
ab open "$BASE_URL$ARTICLE" >/dev/null 2>&1
ab eval "localStorage.setItem('theme','light')" >/dev/null 2>&1
ab open "$BASE_URL$ARTICLE" >/dev/null 2>&1
ab wait --load load >/dev/null 2>&1
wait_js "dock && dock.querySelectorAll('button').length === 4"
ring_ok "hard load, stored light"
ab eval "localStorage.removeItem('theme')" >/dev/null 2>&1

# --- the dock does not cover the last article link at the page bottom --------------------------------------------------------------
fresh "$ARTICLE" 375 812
ev "window.scrollTo(0, document.documentElement.scrollHeight); return 'bottom'" >/dev/null
ab wait --fn "scrollY >= document.documentElement.scrollHeight - innerHeight - 1" >/dev/null 2>&1
check "at the page bottom no article link or button sits under the dock" "see value" eq "$(pg <<'JS'
const d = dock.getBoundingClientRect();
const hit = [...document.querySelectorAll('article a, article button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width && r.bottom > d.top && r.top < d.bottom && r.right > d.left && r.left < d.right; });
return hit.length === 0 ? 'ok' : hit.map((e) => e.outerHTML.slice(0, 60) + JSON.stringify(e.getBoundingClientRect())).join(',') + ' dock ' + JSON.stringify(d);
JS
)" ok

check "zero console errors" "$(console_errors)" eq "$(console_errors)" 0

[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
