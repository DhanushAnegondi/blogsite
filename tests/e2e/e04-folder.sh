#!/usr/bin/env bash
# E04 series folder (#66): the folder on /series/pipelines opens by click, Tab+Enter, Tab+Space and tap and fans the first
# 3 member covers on the site curve in 400ms (AC-1); the member list is in the DOM while it is closed (AC-2); under reduced
# motion the open fan shows at once with no tween (AC-3); the stock colour lives only inside [data-folder] (AC-4).
# Motion is JS-driven (getAnimations() is empty), so a rAF sampler starts on the click event and reads each card wrapper's
# computed transform (translate px, rotate deg). Needs a dev server on the prepared #65 content plus a one-member series:
#   bash tests/e2e/e04-folder.sh prepare
#   CONTENT_DIR=scratch/e04-series-content npm run dev -- -p 3101
#   BASE_URL=http://localhost:3101 bash tests/e2e/e04-folder.sh
# Env: BASE_URL (default http://localhost:3101), SERIES (default /series/pipelines; the checks adapt to its member count),
# SHOTS_DIR (default results/e04/shots), STOCK_RGB (the series' stock colour, default orange). Any other SERIES (a real one,
# e.g. /series/system-design-de) fans min(members, 3) covers; the fixture's one-member /series/solo is then skipped.
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

CONTENT_OUT="scratch/e04-series-content"
if [ "${1:-}" = prepare ]; then
  bash tests/e2e/e04-series.sh prepare || exit 1
  printf -- '---\ntitle: Solo\ndescription: One member.\ncall_letters: SOL\nstock: cyan\nmembers:\n  - slug: first-post\n---\n' >"$CONTENT_OUT/series/solo.md"
  echo "prepared $CONTENT_OUT/series/solo.md"
  exit 0
fi

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e04/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e04-folder-$$)"
TOUCH_SESSION="$SESSION-touch"
SERIES="${SERIES:-/series/pipelines}"
FLAP="[data-folder] button"
STOCK_RGB="${STOCK_RGB:-rgb(255, 122, 26)}"
FIXTURE=0; [ "$SERIES" = /series/pipelines ] && FIXTURE=1
# The member rows the server renders; the folder fans the first three of them.
N="$(curl -s "$BASE_URL$SERIES" 2>/dev/null | grep -o '<[a-z]* data-series-member="true"' | wc -l)"
if [ "$N" -lt 1 ]; then echo "FAIL preflight: $BASE_URL$SERIES shows no member rows (is the server up on the right content?)"; exit 1; fi
C=$((N < 3 ? N : 3))
export AGENT_BROWSER_DEFAULT_TIMEOUT="${AGENT_BROWSER_DEFAULT_TIMEOUT:-6000}" # a missing flap must fail fast, not wait 25s per check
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
le() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a<=b && a!="")}'; }
ge() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a>=b && a!="")}'; }
kv() { printf '%s' "$got" | tr ';' '\n' | awk -F= -v k="$1" '$1==k{print substr($0, length(k)+2)}'; }
trap 'agent-browser --session "$SESSION" close >/dev/null 2>&1 || true; agent-browser --session "$TOUCH_SESSION" close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <path> <width> <height> [reduced|dark]: a new page load at that size, waiting for the h1
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" "$3" >/dev/null 2>&1
  case "${4:-}" in
    reduced) ab set media light reduced-motion >/dev/null 2>&1 ;;
    dark) ab set media dark >/dev/null 2>&1 ;;
    *) ab set media light >/dev/null 2>&1 ;;
  esac
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait --fn "!!document.querySelector('main h1')" >/dev/null 2>&1
}
expanded() { ev "const b = document.querySelector('$FLAP'); return b ? b.getAttribute('aria-expanded') : 'no-button'"; }
wait_expanded() { ab wait --fn "(document.querySelector('$FLAP')||{getAttribute(){}}).getAttribute('aria-expanded')==='$1'" >/dev/null 2>&1; }
tab_to_flap() { # the last crumb is the focusable just before the folder; one Tab lands on the flap
  ab focus "nav[aria-label=Breadcrumb] li:last-child a" >/dev/null 2>&1
  ab press Tab >/dev/null 2>&1
  eq "$(ev "return document.activeElement === document.querySelector('$FLAP')")" true
}

# Page-side helpers: card wrappers, their pose, the sampler and the site curve (bezier/unbezier copied from e01-rise.sh).
HELPERS="
const flap = () => document.querySelector('[data-folder] button');
const cards = () => [...document.querySelectorAll('[data-folder] [data-fan-card]')];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise(requestAnimationFrame);
const pose = (el) => { const m = new DOMMatrix(getComputedStyle(el).transform); return [m.m41, m.m42, Math.atan2(m.m12, m.m11) * 180 / Math.PI]; };
const near = (a, b) => Math.abs(a[0] - b[0]) <= 0.5 && Math.abs(a[1] - b[1]) <= 0.5 && Math.abs(a[2] - b[2]) <= 0.1;
const bezier = (p) => { const [x1, y1, x2, y2] = [0.23, 1, 0.32, 1]; let lo = 0, hi = 1, t = p;
  const bx = (s) => 3 * x1 * s * (1 - s) ** 2 + 3 * x2 * s * s * (1 - s) + s ** 3;
  for (let i = 0; i < 40; i++) { t = (lo + hi) / 2; if (bx(t) < p) lo = t; else hi = t; }
  return 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3; };
const unbezier = (v) => { let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (bezier(m) < v) lo = m; else hi = m; } return lo; };
// Starts on the click event itself (capture, before React), so row 0 is the closed pose and t is ms since the activation.
const arm = (span) => { const s = window.__s = { rows: [], done: false };
  flap().addEventListener('click', (e) => { const t0 = e.timeStamp; const loop = () => { const t = performance.now() - t0; s.rows.push([t, ...cards().map(pose)]); if (t < span) requestAnimationFrame(loop); else s.done = true; }; loop(); }, { once: true, capture: true }); };
const sampled = async () => { for (let i = 0; i < 100 && !(window.__s && window.__s.done); i++) await sleep(50); return !!(window.__s && window.__s.done); };
const settled = async () => { let still = 0, prev = cards().map(pose); for (let i = 0; i < 200 && still < 8; i++) { await frame(); const now = cards().map(pose); still = now.every((p, k) => near(p, prev[k])) ? still + 1 : 0; prev = now; } };
const inFolder = () => document.getAnimations().filter((a) => a.effect && document.querySelector('[data-folder]').contains(a.effect.target)).length;
"

# Timings of one open: when each card first moves, when it is within 0.5px / 0.1deg of its end for good, and how well its
# mid samples fit the site curve (one start per card; a card starts 35ms after the last and ends at 400ms).
read -r -d '' ANALYSE <<'JS'
const rows = window.__s.rows, n = rows[0].length - 1, start = rows[0], end = rows.at(-1);
const dts = rows.slice(1).map((r, i) => r[0] - rows[i][0]).sort((a, b) => a - b);
const out = ['n=' + n, 'frame=' + dts[dts.length >> 1].toFixed(1), 'moved=' + (end.slice(1).every((p, k) => !near(p, start[k + 1])))];
const est = [];
for (let c = 1; c <= n; c++) {
  const d = rows.findIndex((r) => !near(r[c], start[c]));
  let k = rows.length - 1; while (k > 0 && near(rows[k - 1][c], end[c])) k--;
  const dur = 400 - 35 * (c - 1);
  const mid = rows.filter((r) => { const p = (r[c][1] - start[c][1]) / (end[c][1] - start[c][1]); return p > 0.05 && p < 0.95; })
    .map((r) => r[0] - dur * unbezier((r[c][1] - start[c][1]) / (end[c][1] - start[c][1])));
  const med = mid.length ? [...mid].sort((x, y) => x - y)[mid.length >> 1] : NaN;
  est.push(med);
  out.push('diff' + c + '=' + (d < 0 ? 'never' : rows[d][0].toFixed(0)), 'settle' + c + '=' + rows[k][0].toFixed(0),
    'mid' + c + '=' + mid.length, 'off' + c + '=' + (mid.length >= 4 ? mid.filter((v) => Math.abs(v - med) > 25).length : 'none'));
}
out.push('ordered=' + est.every((v, i) => i === 0 || v > est[i - 1]));
return out.join(';');
JS

# --- AC-2 closed: the list is in the DOM, the flap says collapsed, nothing but the top cover peeks --------------------------
read -r -d '' CLOSED <<'JS'
const f = flap();
const top = f ? f.getBoundingClientRect().top : NaN;
const region = f && document.getElementById(f.getAttribute('aria-controls'));
const peek = cards().filter((c) => +getComputedStyle(c).opacity > 0.01).map((c) => top - c.getBoundingClientRect().top);
return [
  'members=' + document.querySelectorAll('[data-series-member]').length,
  'exp=' + (f ? f.getAttribute('aria-expanded') : 'no-button'),
  'cards=' + cards().length,
  'hidden=' + (region ? region.getAttribute('aria-hidden') : 'no-region'),
  'peek=' + (peek.length ? Math.max(...peek).toFixed(0) : 'none'),
  'visible=' + peek.length,
  'tag=' + (f ? f.tagName + '/' + f.type : 'none'),
].join(';');
JS
fresh "$SERIES" 1440 900
got="$(printf '%s%s' "$HELPERS" "$CLOSED" | ev)"
echo "info  closed: $got"
check "AC-2 closed: every member is in the DOM and the flap is a collapsed button" "got $got" eq "$(kv members)|$(kv exp)|$(kv tag)" "$N|false|BUTTON/button"
check "AC-2 closed: the fan region is aria-hidden" "got $(kv hidden)" eq "$(kv hidden)" true
check "AC-2 closed: one card per member (at most three), only the top cover peeks, at most 16px above the flap" "got $(kv visible) peek $(kv peek)" eq "$(kv cards)|$(kv visible)|$([ "$(kv peek)" != none ] && [ "$(kv peek)" -le 16 ] && echo ok)" "$C|1|ok"

# --- AC-1: click, Tab+Enter, Tab+Space, tap each flip aria-expanded and fan on the site curve in 400ms ---------------------
for mode in click enter space tap; do
  if [ "$mode" = tap ]; then
    SAVED="$SESSION"; SESSION="$TOUCH_SESSION"
    ab open about:blank >/dev/null 2>&1
    ab set device "iPhone 12" >/dev/null 2>&1
    ab open "$BASE_URL$SERIES" >/dev/null 2>&1 || ab open "$BASE_URL$SERIES" >/dev/null 2>&1
    ab wait --load load >/dev/null 2>&1
    ab wait --fn "!!document.querySelector('main h1')" >/dev/null 2>&1
  else
    fresh "$SERIES" 1440 900
  fi
  printf '%s\narm(1100); return "armed"' "$HELPERS" | ev >/dev/null
  case "$mode" in
    click) ab click "$FLAP" >/dev/null 2>&1 ;;
    tap) ab tap "$FLAP" >/dev/null 2>&1 ;;
    enter) tab_to_flap || echo "info  enter: the flap did not take focus from the last crumb"; ab press Enter >/dev/null 2>&1 ;;
    space) tab_to_flap || echo "info  space: the flap did not take focus from the last crumb"; ab press Space >/dev/null 2>&1 ;;
  esac
  wait_expanded true
  check "AC-1 $mode: aria-expanded goes true" "got $(expanded)" eq "$(expanded)" true
  got="$(printf '%s\nawait sampled();\n%s' "$HELPERS" "$ANALYSE" | ev)"
  echo "info  $mode: $got"
  check "AC-1 $mode: the cards moved to a fanned pose" "got $got" eq "$(kv n)|$(kv moved)" "$C|true"
  check "AC-1 $mode: the first card moves within 60ms (frame 2 or 3)" "got $(kv diff1)" le "$(kv diff1)" 60
  check "AC-1 $mode: the last card (starts 35ms after the one before) moves within $((60 + 35 * (C - 1)))ms" "got $(kv diff$C)" le "$(kv diff$C)" "$((60 + 35 * (C - 1)))"
  frame="$(kv frame)"
  last_settle="$(kv settle$C)" # the cards start in order, so the last one settles last
  latest="$(for c in $(seq 1 "$C"); do kv settle$c; done | sort -n | tail -1)"
  check "AC-1 $mode: every card is settled (0.5px, 0.1deg) by 400ms + 1 frame" "latest settle $latest, frame $frame" \
    eq "$(awk -v m="$latest" -v f="$frame" 'BEGIN{print (m<=400+f && m>0) ? "ok" : "late"}')" ok
  check "AC-1 $mode: the last card is not settled before 250ms (a 400ms tween, not a jump)" "got $last_settle" ge "$last_settle" 250
  fits=ok
  for c in $(seq 1 "$C"); do v="$(kv off$c)"; { [ -n "$v" ] && [ "$v" != none ] && [ "$v" -le 1 ]; } || fits=off; done
  [ "$(kv ordered)" = true ] || fits=off
  check "AC-1 $mode: mid samples fit the site curve (one start per card; at most 1 sample of a card 25ms off it; cards start in order)" "got $got" eq "$fits" ok
  case "$mode" in
    click) ab click "$FLAP" >/dev/null 2>&1 ;;
    tap) ab tap "$FLAP" >/dev/null 2>&1 ;;
    enter) ab press Enter >/dev/null 2>&1 ;;
    space) ab press Space >/dev/null 2>&1 ;;
  esac
  wait_expanded false
  check "AC-1 $mode: activating again closes" "got $(expanded)" eq "$(expanded)" false
  if [ "$mode" = tap ]; then SESSION="$SAVED"; fi
done

# --- AC-1 edge: two activations 100ms apart end closed, every card back at its closed pose, nothing still running ----------
read -r -d '' DOUBLE <<'JS'
const b = flap(), closed = cards().map(pose);
b.click(); await sleep(100); b.click();
const t0 = performance.now();
let t = NaN; for (let i = 0; i < 100; i++) { await frame(); if (cards().every((c, k) => near(pose(c), closed[k]))) { t = performance.now() - t0; break; } }
await sleep(300);
return 'exp=' + b.getAttribute('aria-expanded') + ';closedAt=' + t.toFixed(0) + ';stays=' + cards().every((c, k) => near(pose(c), closed[k])) + ';anims=' + inFolder();
JS
fresh "$SERIES" 1440 900
got="$(printf '%s%s' "$HELPERS" "$DOUBLE" | ev)"
echo "info  double: $got"
check "AC-1 two clicks 100ms apart end closed, no stuck half-open frame, no animation left" "got $got" eq "$(kv exp)|$(kv stays)|$(kv anims)" "false|true|0"
check "AC-1 ...and every card is at its closed pose within 500ms of the second click" "got $(kv closedAt)" le "$(kv closedAt)" 500

# --- Esc closes and keeps focus on the flap; the focus ring shows in both themes, on the stock fill -------------------------
for theme in light dark; do
  fresh "$SERIES" 1440 900 "$([ "$theme" = dark ] && echo dark)"
  tab_to_flap || echo "info  $theme: the flap did not take focus from the last crumb"
  got="$(ev "const c = getComputedStyle(document.querySelector('$FLAP')); return 'style=' + c.outlineStyle + ';colour=' + c.outlineColor + ';fill=' + c.backgroundColor + ';width=' + c.outlineWidth")"
  echo "info  ring $theme: $got"
  check "AC-1 $theme: the flap's :focus-visible ring is drawn (outline-style not none)" "got $got" eq "$([ "$(kv style)" != none ] && [ -n "$(kv style)" ] && echo ok)" ok
  check "AC-1 $theme: the ring colour differs from the stock fill" "got $got" eq "$([ "$(kv colour)" != "$(kv fill)" ] && [ -n "$(kv colour)" ] && echo ok)" ok
done
ab press Enter >/dev/null 2>&1
wait_expanded true
ab press Escape >/dev/null 2>&1
wait_expanded false
check "AC-1 Esc closes an open folder" "got $(expanded)" eq "$(expanded)" false
check "AC-1 Esc leaves focus on the flap button" "" eq "$(ev "return document.activeElement === document.querySelector('$FLAP')")" true

# --- AC-3: under reduced motion the open fan shows at once, covers above the flap, no tween -------------------------------
read -r -d '' REDUCED <<'JS'
await sampled();
const rows = window.__s.rows, end = rows.at(-1), f = flap().getBoundingClientRect();
const k = rows.findIndex((r) => r.slice(1).every((p, i) => near(p, end[i + 1])));
return [
  'exp=' + flap().getAttribute('aria-expanded'),
  'moved=' + end.slice(1).some((p, i) => !near(p, rows[0][i + 1])),
  'settledRow=' + k + '@' + (k < 0 ? 'never' : rows[k][0].toFixed(0)),
  'above=' + cards().every((c) => c.getBoundingClientRect().top < f.top),
  'opaque=' + cards().every((c) => +getComputedStyle(c).opacity === 1),
  'anims=' + inFolder(),
].join(';');
JS
fresh "$SERIES" 1440 900 reduced
printf '%s\narm(600); return "armed"' "$HELPERS" | ev >/dev/null
ab click "$FLAP" >/dev/null 2>&1
wait_expanded true
got="$(printf '%s%s' "$HELPERS" "$REDUCED" | ev)"
echo "info  reduced: $got"
check "AC-3 reduced: the open state is a fanned pose, visible, opaque and above the flap" "got $got" eq "$(kv exp)|$(kv moved)|$(kv above)|$(kv opaque)" "true|true|true|true"
check "AC-3 reduced: the fan is at its final transforms on the first sampled frame after the click" "got $(kv settledRow)" eq "$(kv settledRow | cut -d@ -f1)" 1
check "AC-3 reduced: no animation runs in the folder" "got $(kv anims)" eq "$(kv anims)" 0

# --- AC-4: the stock colour is inside [data-folder] only; everything else in main is gray -------------------------------------
read -r -d '' STOCK <<'JS'
const gray = (c) => { const m = c.match(/\d+(\.\d+)?/g).map(Number); return Math.max(m[0], m[1], m[2]) - Math.min(m[0], m[1], m[2]) <= 3; };
const back = document.querySelector('[data-folder] [data-folder-back]'), f = flap();
const outside = [...document.querySelectorAll('main *')].filter((e) => !e.closest('[data-folder]') && !e.closest('[data-status]') && !e.matches('[data-status]'));
const bad = outside.filter((e) => { const c = getComputedStyle(e); return !gray(c.color) || !gray(c.backgroundColor); });
return 'back=' + (back ? getComputedStyle(back).backgroundColor : 'none') + ';flap=' + (f ? getComputedStyle(f).backgroundColor : 'none') + ';checked=' + outside.length + ';bad=' + bad.map((e) => e.tagName).join(',');
JS
for theme in light dark; do
  fresh "$SERIES" 1440 900 "$([ "$theme" = dark ] && echo dark)"
  got="$(printf '%s%s' "$HELPERS" "$STOCK" | ev)"
  echo "info  stock $theme: $got"
  check "AC-4 $theme: the folder back and flap are the series' stock token" "got $got" eq "$(kv back)|$(kv flap)" "$STOCK_RGB|$STOCK_RGB"
  check "AC-4 $theme: every element outside the folder and the status marks is gray" "got $got" eq "$(kv bad)" ""
done

# --- Geometry: open folder box = closed box, no cover over the crumbs, h1 or description, no sideways scroll -----------------
read -r -d '' BOX <<'JS'
const r = (s) => document.querySelector(s).getBoundingClientRect();
return 'h=' + r('[data-folder]').height.toFixed(1) + ';w=' + r('[data-folder]').width.toFixed(1) + ';hscroll=' + (document.documentElement.scrollWidth > innerWidth);
JS
read -r -d '' COVER <<'JS'
await settled();
const hit = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
const others = ['nav[aria-label=Breadcrumb]', 'main h1', 'main h1 + p'].map((s) => document.querySelector(s));
const bad = cards().filter((c) => others.some((o) => hit(c.getBoundingClientRect(), o.getBoundingClientRect())));
const f = flap().getBoundingClientRect();
return 'hits=' + bad.length + ';above=' + cards().every((c) => c.getBoundingClientRect().top < f.top) + ';h=' + document.querySelector('[data-folder]').getBoundingClientRect().height.toFixed(1) + ';hscroll=' + (document.documentElement.scrollWidth > innerWidth);
JS
for w in 1440 375 320; do
  fresh "$SERIES" "$w" 812
  got="$(printf '%s%s' "$HELPERS" "$BOX" | ev)"
  closed_h="$(kv h)"
  check "design.md $w closed: no horizontal scroll" "got $got" eq "$(kv hscroll)" false
  if [ "$w" != 320 ]; then check "UX $w the folder fits the column (<= $((w - 32))px wide)" "got $(kv w)" le "$(kv w)" "$((w - 32))"; fi
  ab click "$FLAP" >/dev/null 2>&1
  wait_expanded true
  got="$(printf '%s%s' "$HELPERS" "$COVER" | ev)"
  echo "info  open $w: closed h=$closed_h, $got"
  check "geometry $w open: no cover touches the breadcrumbs, h1 or description" "got $got" eq "$(kv hits)" 0
  check "geometry $w open: every cover's top is above the flap top" "got $got" eq "$(kv above)" true
  check "geometry $w open: the folder box is as high as when closed (CLS 0)" "closed $closed_h got $(kv h)" eq "$(kv h)|$([ -n "$closed_h" ] && echo y)" "$closed_h|y"
  check "design.md $w open: no horizontal scroll" "got $got" eq "$(kv hscroll)" false
  [ "$w" = 1440 ] && ab screenshot "$SHOTS_DIR/folder-ours-open-1440.png" >/dev/null 2>&1
  [ "$w" = 375 ] && ab screenshot "$SHOTS_DIR/folder-ours-open-375.png" >/dev/null 2>&1
done
fresh "$SERIES" 1440 900
ab screenshot "$SHOTS_DIR/folder-ours-closed-1440.png" >/dev/null 2>&1

# --- Fewer members: the fan holds what exists (the fixture's one-member series; a real series is checked above) ---------------
if [ "$FIXTURE" = 1 ]; then
fresh /series/solo 1440 900
got="$(ev "return 'cards=' + document.querySelectorAll('[data-folder] [data-fan-card]').length + ';members=' + document.querySelectorAll('[data-series-member]').length")"
check "edge: a one-member series has one fan card and one list row" "got $got" eq "$(kv cards)|$(kv members)" "1|1"
ab click "$FLAP" >/dev/null 2>&1
wait_expanded true
check "edge: ...and it opens" "got $(expanded)" eq "$(expanded)" true
else echo "SKIP edge: /series/solo is the fixture's one-member series; $SERIES has $N member(s) and $C fan card(s), checked above"; fi

errors="$(ab console 2>/dev/null | grep -c '^\[error\]')"
check "no console errors on the series page" "$errors" eq "$errors" 0
[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
