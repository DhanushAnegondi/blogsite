#!/usr/bin/env bash
# E04 series member rise (#120): member rows entirely below the fold rise 10px + fade over 200ms on the site ease, 40ms
# apart in series order, once (AC-1); rows visible at first paint and the folder never animate on scroll (AC-2); a planned
# row rises like its neighbours and has no href (AC-3); Tab onto a hidden link row shows it in the focusin frame, and
# reduced motion leaves every row static (AC-4). GSAP is JS-driven (getAnimations() is empty), so a rAF sampler reads the
# computed transform and opacity (helpers copied from e01-rise.sh). The fixtures hold no series long enough to scroll, so
# `prepare` builds a content folder with a long /series/pipelines:
#   bash tests/e2e/e04-rise.sh prepare
#   CONTENT_DIR=scratch/e04-rise-content npm run dev -- -p 3102
#   BASE_URL=http://localhost:3102 bash tests/e2e/e04-rise.sh
# Env: BASE_URL (default http://localhost:3102), SERIES (default /series/pipelines; under 18 members the run is skipped), SHOTS_DIR (default results/e04/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

CONTENT_OUT="scratch/e04-rise-content"
if [ "${1:-}" = prepare ]; then
  rm -rf "$CONTENT_OUT" && mkdir -p "$CONTENT_OUT" && cp -r tests/fixtures/content/. "$CONTENT_OUT/" || exit 1
  {
    printf -- '---\ntitle: Pipelines\ndescription: Data pipelines built from real repo material.\ncall_letters: PIP\nstock: orange\nmembers:\n'
    printf -- '  - slug: first-post\n  - slug: second-post\n'
    for n in $(seq 1 16); do printf -- '  - planned: Planned piece %s\n' "$n"; done
    printf -- '  - slug: third-post\n---\n'
  } >"$CONTENT_OUT/series/pipelines.md"
  echo "prepared $CONTENT_OUT/series/pipelines.md"
  exit 0
fi

BASE_URL="${BASE_URL:-http://localhost:3102}"
SHOTS_DIR="${SHOTS_DIR:-results/e04/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e04-rise-$$)"
SERIES="${SERIES:-/series/pipelines}"
export AGENT_BROWSER_DEFAULT_TIMEOUT="${AGENT_BROWSER_DEFAULT_TIMEOUT:-8000}"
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

fresh() { # fresh <w> <h> [media flags...]: about:blank first, then the page; the first compile can abort the open
  local w="$1" h="$2"
  shift 2
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$w" "$h" >/dev/null 2>&1
  ab set media light "$@" >/dev/null 2>&1
  ab open "$BASE_URL$SERIES" >/dev/null 2>&1 || ab open "$BASE_URL$SERIES" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait "[data-series-member]" >/dev/null 2>&1
}

# Page-side helpers: the member rows, waiting for the motion runtime to hide the rows below the fold, and the site curve.
HELPERS="
const rows = () => [...document.querySelectorAll('[data-series-member]')];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const frame = () => new Promise(requestAnimationFrame);
const ty = (el) => new DOMMatrix(getComputedStyle(el).transform).m42;
const bezier = (p) => { const [x1, y1, x2, y2] = [0.23, 1, 0.32, 1]; let lo = 0, hi = 1, t = p;
  const bx = (s) => 3 * x1 * s * (1 - s) ** 2 + 3 * x2 * s * s * (1 - s) + s ** 3;
  for (let i = 0; i < 40; i++) { t = (lo + hi) / 2; if (bx(t) < p) lo = t; else hi = t; }
  return 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3; };
const unbezier = (v) => { let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (bezier(m) < v) lo = m; else hi = m; } return lo; };
const ready = async () => { for (let i = 0; i < 80; i++) { if (rows().at(-1).style.opacity === '0') return true; await sleep(100); } return false; };
"

# --- preflight: the series page, long enough to scroll ---------------------------------------------------------------------
# The rise needs 18 rows to sample, so a shorter series (a real one) is skipped with its count, never failed; a page that
# is not served at all still fails, so a dead server cannot pass by skipping.
page="$(curl -s -w '\n%{http_code}' "$BASE_URL$SERIES" 2>/dev/null)"
code="${page##*$'\n'}"
if [ "$code" != 200 ]; then echo "FAIL preflight: $BASE_URL$SERIES answers HTTP ${code:-none}; is the dev server up on CONTENT_DIR=$CONTENT_OUT (header of this file)?"; exit 1; fi
n="$(grep -o '<[a-z]* data-series-member="true"' <<<"$page" | wc -l)"
if [ "$n" -lt 18 ]; then echo "SKIP rise: needs >= 18 member rows, series has $n"; exit 0; fi
echo "PASS preflight: $n member rows on $BASE_URL$SERIES"

# ---- 375px: rise timings, first paint, planned rows, once ---------------------------------------------------------------
fresh 375 812
got="$(ev "$HELPERS
return await ready()")"
check "motion runtime hid the rows below the fold" "got $got" eq "$got" true
ab screenshot "$SHOTS_DIR/rise-375-before.png" >/dev/null 2>&1

# One run, one scroll to the list end: every frame samples the rows that start hidden (AC-1, AC-3) and the rows in view at
# first paint plus the folder (AC-2). A row's start is recovered from its samples: t - 200 * (time fraction the site curve
# needs to reach the sampled opacity), averaged over the in-flight samples (dev-mode frames hitch on first paint).
got="$(ev "$HELPERS
const all = rows();
const hidden = all.filter((a) => a.style.opacity === '0');
const seen = all.filter((a) => a.style.opacity !== '0' && a.getBoundingClientRect().top < innerHeight);
const folder = document.querySelector('[data-folder]');
const log = hidden.map(() => []); let moved = 0;
let stop = false; const t0 = performance.now();
const loop = () => { const t = performance.now() - t0;
  hidden.forEach((a, i) => log[i].push([t, +getComputedStyle(a).opacity, ty(a)]));
  if ([...seen, folder].some((a) => getComputedStyle(a).opacity !== '1' || getComputedStyle(a).transform !== 'none')) moved++;
  if (!stop) requestAnimationFrame(loop); };
requestAnimationFrame(loop);
scrollTo(0, 99999);
await sleep(1500); stop = true;
const res = hidden.map((a, i) => { const l = log[i]; const mid = l.filter((s) => s[1] > 0.05 && s[1] < 0.95);
  const fit = mid.map((s) => s[0] - 200 * unbezier(s[1]));
  const end = (l.find((s) => s[1] >= 0.999 && s[2] === 0) || [NaN])[0];
  const start = fit.reduce((x, y) => x + y, 0) / fit.length;
  const at100 = l.filter((s) => s[1] > 0 && s[1] < 1).reduce((b, s) => (Math.abs(s[0] - start - 100) < Math.abs(b[0] - start - 100) ? s : b));
  return { i, planned: a.hasAttribute('data-planned'), start, end, spread: Math.max(...fit) - Math.min(...fit), samples: mid.length, dev: Math.max(...mid.map((s) => Math.abs(s[2] - 10 * (1 - s[1])))), first: l[0][1] + '|' + l[0][2], at100 }; });
window.__res = res.filter((r) => r.samples >= 2); window.__moved = moved;
window.__info = { hidden: hidden.length, seen: seen.length, folder: !!folder, plannedHidden: hidden.filter((a) => a.hasAttribute('data-planned')).length, plannedHref: all.filter((a) => a.hasAttribute('data-planned') && a.hasAttribute('href')).length };
return JSON.stringify({ ...window.__info, sampled: window.__res.length, moved, rows: window.__res.map((r) => ({ i: r.i, planned: r.planned, start: Math.round(r.start), end: Math.round(r.end), samples: r.samples, spread: Math.round(r.spread), dev: +r.dev.toFixed(1), first: r.first })) })")"
echo "sampled: $got"
ev_info() { local o; o="$(ev "const i = window.__info; return i.hidden >= 10 && i.seen >= 1 && i.folder")"; grep -q true <<<"$o"; }
check "AC-1 at least 10 rows start hidden below the fold and at least 1 row is in view at load" "$got" ev_info
ev_first() { local o; o="$(ev "return window.__res.length >= 8 && window.__res.slice(0, 10).every((r) => r.first === '0|10')")"; grep -q true <<<"$o"; }
check "AC-1 a below-fold row starts at opacity 0 and translateY 10" "$got" ev_first
ev_count() { local o; o="$(ev "return window.__res.length >= 8")"; grep -q true <<<"$o"; }
check "AC-1 at least 8 rows were sampled mid-rise" "$got" ev_count
ev_dur() { local o; o="$(ev "return window.__res.length >= 8 && window.__res.every((r) => r.end - r.start >= 140 && r.end - r.start <= 280)")"; grep -q true <<<"$o"; }
check "AC-1 every row finishes 200ms after its start (+-80ms)" "$got" ev_dur
ev_path() { local o; o="$(ev "return window.__res.length >= 8 && window.__res.every((r) => r.dev < 2)")"; grep -q true <<<"$o"; }
check "AC-1 translateY travels 10px to 0 with opacity (<= 2px off the curve in every sample)" "$got" ev_path
ev_ease() { local o; o="$(ev "return window.__res.length >= 8 && window.__res.every((r) => r.samples >= 3 && r.spread < 40)")"; grep -q true <<<"$o"; }
check "AC-1 opacity follows the site curve: one start time fits every in-flight sample (spread < 40ms)" "$got" ev_ease
ev_stagger() { local o; o="$(ev "const s = window.__res.slice(0, 10).map((r) => r.start); return s.length >= 6 && s.slice(1).every((v, i) => v - s[i] >= 25 && v - s[i] <= 60)")"; grep -q true <<<"$o"; }
check "AC-1 rows start 40ms apart in series order (25..60ms, first ten)" "$got" ev_stagger
ev_clear() { local o; o="$(ev "$HELPERS
return rows().every((a) => getComputedStyle(a).opacity === '1' && ty(a) === 0 && !a.getAttribute('style'))")"; grep -q true <<<"$o"; }
check "AC-1 after the rise every row is at opacity 1, no offset, no inline style (clearProps)" "$got" ev_clear
ev_static() { local o; o="$(ev "return window.__moved === 0")"; grep -q true <<<"$o"; }
check "AC-2 rows in view at first paint and the folder stay opacity 1 / transform none on every frame of the scroll" "moved frames $(ev 'return window.__moved')" ev_static
ev_planned() { local o; o="$(ev "return window.__info.plannedHidden >= 1 && window.__res.some((r) => r.planned) && window.__info.plannedHref === 0")"; grep -q true <<<"$o"; }
check "AC-3 a planned row starts hidden, rises with its neighbours and has no href" "$got" ev_planned
ev_mid() { ev "const p = window.__res.filter((r) => r.planned).slice(0, 1).concat(window.__res.filter((r) => !r.planned).slice(0, 1)); return p.map((r) => 'row ' + r.i + (r.planned ? ' planned' : ' link') + ' at ' + Math.round(r.at100[0] - r.start) + 'ms opacity ' + r.at100[1].toFixed(2) + ' translateY ' + r.at100[2].toFixed(1)).join('; ')"; }
echo "mid-rise values (rAF samples nearest 100ms after each row's start): $(ev_mid)"
ab screenshot "$SHOTS_DIR/rise-375.png" >/dev/null 2>&1

# Once: back to the top, down again; a row that rose must not hide or rise again.
got="$(ev "$HELPERS
scrollTo(0, 0); while (scrollY > 0) await frame();
let bad = 0, n = 0; scrollTo(0, 99999);
for (let i = 0; i < 45; i++) { await frame(); n++; if (rows().some((a) => getComputedStyle(a).opacity !== '1' || ty(a) !== 0 || a.getAttribute('style'))) bad++; }
return bad + '|' + n")"
check "AC-1 once: scrolling up and down again never hides or re-rises a row" "bad|frames $got" eq "$got" "0|45"

# ---- #213: the "planned" label starts at one x on every planned row, whatever digits the count has -----------------------
for w in 1280 375; do
  fresh "$w" 812
  got="$(ev "$HELPERS
const lefts = rows().filter((r) => r.hasAttribute('data-planned')).map((r) => r.lastElementChild.firstElementChild.getBoundingClientRect().left);
return lefts.length + '|' + (Math.max(...lefts) - Math.min(...lefts) < 0.5)")"
  check "#213 $w the planned label has one x on all 16 planned rows (counts 3 to 18: one and two digits)" "rows|one x $got" eq "$got" "16|true"
done

# ---- AC-4: a Tab walk to the last row (a link, hidden) in the no-preference run -------------------------------------------
fresh 375 812
got="$(ev "$HELPERS
window.__f = null;
document.addEventListener('focusin', (e) => { const a = e.target.closest('[data-series-member]'); if (a) window.__f = [a.getAttribute('href'), getComputedStyle(a).opacity, getComputedStyle(a).transform].join('|'); });
const last = rows().at(-1); if (!(await ready())) return 'not-ready';
return last.getAttribute('href') + '|' + getComputedStyle(last).opacity")"
check "AC-4 the last row is a link and reads opacity 0 before it has focus" "got $got" eq "$got" "/writing/third-post|0"
for _ in 1 2 3 4 5 6 7 8 9 10 11 12; do
  ab press Tab >/dev/null 2>&1
  [ "$(ev "return document.activeElement === [...document.querySelectorAll('[data-series-member]')].at(-1)")" = true ] && break
done
got="$(ev "return window.__f")"
check "AC-4 Tab onto the hidden last row: opacity 1 and transform none in the focusin frame" "got $got" eq "$got" "/writing/third-post|1|none"
ab screenshot "$SHOTS_DIR/rise-375-tab.png" >/dev/null 2>&1

# ---- AC-4: reduced motion, every row static ----------------------------------------------------------------------------------
fresh 375 812 reduced-motion
got="$(ev "$HELPERS
let bad = 0, n = 0; const t0 = performance.now();
while (performance.now() - t0 < 1800) { if (performance.now() - t0 > 600) scrollTo(0, 99999); await frame(); n++;
  if (rows().some((a) => getComputedStyle(a).opacity !== '1' || getComputedStyle(a).transform !== 'none')) bad++; }
return bad + '|' + (rows().length >= 18)")"
check "AC-4 reduced motion: every row opacity 1 / transform none on load and while scrolling" "bad frames|rows $got" eq "$got" "0|true"
ab screenshot "$SHOTS_DIR/rise-375-reduced.png" >/dev/null 2>&1

[ "$failed" = 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit "$failed"
