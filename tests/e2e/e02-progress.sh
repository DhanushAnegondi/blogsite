#!/usr/bin/env bash
# E02 reading progress bar (#119): AC-1 scaleX tracks 25/50/75% by transform only, AC-3 the same under reduced motion
# (set on load and switched live), AC-4 phone (375px spans the viewport, no horizontal scroll), AC-5 CLS under 0.05 over a
# full scroll, plus the UX laws (the bar is the only fixed full-width element, nothing else animates over the prose) and
# the motion edge cases: a taller window, a body that changes height, reload mid-article, zero console errors.
# Needs a PRODUCTION server on the fixtures:
#   CONTENT_DIR=tests/fixtures/content npm run build && CONTENT_DIR=tests/fixtures/content npx next start -p 3101
# Env: BASE_URL (default http://localhost:3101), SHOTS_DIR (default results/e02/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e02/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e02-progress-$$)"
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
lt() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a<b)}'; }
ge() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a>=b)}'; }
near() { awk -v a="$1" -v b="$2" -v t="$3" 'BEGIN{d=a-b;if(d<0)d=-d;exit !(d<=t)}'; } # near <got> <want> <tolerance>
trap 'ab close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <path> <width> <height> [reduced]: a new page load at that size, waiting until the bar's runtime is up
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" "$3" >/dev/null 2>&1
  if [ "${4:-}" = reduced ]; then ab set media light reduced-motion >/dev/null 2>&1; else ab set media light >/dev/null 2>&1; fi
  ab console --clear >/dev/null 2>&1
  ab errors --clear >/dev/null 2>&1
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait "[data-progress-bar]" >/dev/null 2>&1
  wait_ready
}
console_errors() {
  local c e
  c="$(ab console 2>/dev/null | grep -c '^\[error\]')"
  e="$(ab errors --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{process.stdout.write(String(JSON.parse(s).data.errors.length))}catch(e){process.stdout.write('0')}})")"
  echo $((c + e))
}

# Shared page-side helpers, prepended to every script that measures: the fill's scaleX, where the article body starts and
# how far it scrolls. The expected fraction is (scrollY - bodyTop) / (bodyHeight - viewportHeight), clamped to 0..1.
read -r -d '' PRE <<'JS'
const fill = document.querySelector('[data-progress-bar]');
const body = document.querySelector('[data-article-body]');
const scale = () => { const m = getComputedStyle(fill).transform; return m === 'none' ? 1 : parseFloat(m.slice(m.indexOf('(') + 1)); };
const geom = () => { const top = body.getBoundingClientRect().top + scrollY; return { top, range: body.getBoundingClientRect().height - innerHeight }; };
const want = () => { const g = geom(); return Math.min(1, Math.max(0, (scrollY - g.top) / g.range)); };
const frames = (n = 2) => new Promise((r) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : r()); f(); });
const to = async (fraction) => { const g = geom(); scrollTo(0, g.top + fraction * g.range); await frames(); };
JS
js() { { printf '%s\n' "$PRE"; cat; } | ev; }
kv() { printf '%s' "$got" | tr ';' '\n' | awk -F= -v k="$1" '$1==k{print $2}'; }

# Waits (on a condition) until the runtime has taken over: scrolled into the body, the fill moves off 0.
wait_ready() {
  ab wait --fn "(()=>{const b=document.querySelector('[data-article-body]');const f=document.querySelector('[data-progress-bar]');if(!b||!f)return false;const top=b.getBoundingClientRect().top+scrollY;scrollTo(0,top+(b.getBoundingClientRect().height-innerHeight)*0.5);const m=getComputedStyle(f).transform;return m!=='none'&&parseFloat(m.slice(m.indexOf('(')+1))>0.3})()" >/dev/null 2>&1
  ab eval "scrollTo(0,0)" >/dev/null 2>&1
}
# Waits until the fill matches the scroll fraction within 2 points (for the cases where a refresh is async).
wait_tracking() {
  ab wait --fn "(()=>{const f=document.querySelector('[data-progress-bar]');const b=document.querySelector('[data-article-body]');const top=b.getBoundingClientRect().top+scrollY;const range=b.getBoundingClientRect().height-innerHeight;const w=Math.min(1,Math.max(0,(scrollY-top)/range));const m=getComputedStyle(f).transform;return Math.abs(parseFloat(m.slice(m.indexOf('(')+1))-w)<=0.02})()" >/dev/null 2>&1
}

# --- preflight --------------------------------------------------------------------------------------------------------
code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL$ARTICLE")"
if [ "$code" != 200 ]; then echo "FAIL preflight: $BASE_URL$ARTICLE answers $code. Build and start on CONTENT_DIR=tests/fixtures/content (header of this file)."; exit 1; fi
echo "PASS preflight: $BASE_URL$ARTICLE answers 200"

# --- AC-1 / AC-3 / AC-4: tracking at 25, 50, 75 % -----------------------------------------------------------------------
read -r -d '' TRACK <<'JS'
const out = [];
const g = geom();
out.push('range=' + Math.round(g.range));
const w0 = fill.offsetWidth;
const inlineWidth = fill.style.width;
for (const f of [0, 0.25, 0.5, 0.75, 1]) { await to(f); out.push('s' + Math.round(f * 100) + '=' + scale().toFixed(3)); }
await to(0.5);
const bar = fill.parentElement;
const r = bar.getBoundingClientRect();
out.push('wDrift=' + Math.abs(fill.offsetWidth - w0).toFixed(2));
out.push('inlineWidth=' + inlineWidth);
out.push('barPos=' + getComputedStyle(bar).position + '/' + Math.round(r.top) + '/' + Math.round(r.height * 10) / 10);
// The page's box excludes the scrollbar gutter (scrollbar-gutter: stable); the bar spans exactly that.
out.push('barW=' + Math.round(r.width) + '/' + Math.round(document.documentElement.getBoundingClientRect().width));
out.push('wide=' + (document.documentElement.scrollWidth > innerWidth));
out.push('lenis=' + document.documentElement.classList.contains('lenis'));
return out.join(';');
JS
track_checks() { # track_checks <label>
  local l="$1"
  check "$l 25% reads scaleX 0.23-0.27" "got $(kv s25)" near "$(kv s25)" 0.25 0.02
  check "$l 50% reads scaleX 0.48-0.52" "got $(kv s50)" near "$(kv s50)" 0.5 0.02
  check "$l 75% reads scaleX 0.73-0.77" "got $(kv s75)" near "$(kv s75)" 0.75 0.02
  check "$l the bar spans the viewport width" "$(kv barW)" eq "$(kv barW | cut -d/ -f1)" "$(kv barW | cut -d/ -f2)"
  check "$l the ends read 0 and 1" "got $(kv s0) / $(kv s100)" eq "$(kv s0)|$(kv s100)" "0.000|1.000"
  check "$l moves by transform only (no width style, width unchanged)" "inline '$(kv inlineWidth)', drift $(kv wDrift)" eq "$(kv inlineWidth)|$(kv wDrift)" "|0.00"
}
fresh "$ARTICLE" 1280 800
got="$(printf '%s' "$TRACK" | js)"
echo "info  1280 track: $got"
check "AC-1 the article scrolls past one viewport (range $(kv range)px)" "" ge "$(kv range)" 400
track_checks "AC-1 1280"
check "UX law the bar is fixed at the top, 3.5px, full viewport width" "$(kv barPos) $(kv barW)" eq "$(kv barPos)" "fixed/0/3.5"

check "AC-1 smooth scroll (Lenis) runs when motion is allowed" "lenis $(kv lenis)" eq "$(kv lenis)" true
ab eval "scrollTo(0,0)" >/dev/null 2>&1
ab screenshot "$SHOTS_DIR/progress-1280-top.png" >/dev/null 2>&1
js <<<"await to(0.5); return 'ok'" >/dev/null
wait_tracking
ab screenshot "$SHOTS_DIR/progress-1280.png" >/dev/null 2>&1
errs="$(console_errors)"
check "AC-1 1280 zero console errors" "got $errs" eq "$errs" 0

fresh "$ARTICLE" 1280 800 reduced
got="$(printf '%s' "$TRACK" | js)"
echo "info  1280 reduced: $got"
track_checks "AC-3 reduced motion"
check "AC-3 smooth scroll is off under reduced motion" "lenis $(kv lenis)" eq "$(kv lenis)" false
# Switching the preference live keeps the bar tracking, both ways.
ab set media light no-preference >/dev/null 2>&1
ab wait --fn "document.documentElement.classList.contains('lenis')" >/dev/null 2>&1
got="$(js <<<"await to(0.5); return 'scale=' + scale().toFixed(3) + ';want=' + want().toFixed(3)")"
check "AC-3 switching reduced motion off live: still tracks at 50%" "$got" near "$(kv scale)" "$(kv want)" 0.02
ab set media light reduced-motion >/dev/null 2>&1
ab wait --fn "!document.documentElement.classList.contains('lenis')" >/dev/null 2>&1
got="$(js <<<"await to(0.75); return 'scale=' + scale().toFixed(3) + ';want=' + want().toFixed(3)")"
check "AC-3 switching reduced motion on live: still tracks at 75%" "$got" near "$(kv scale)" "$(kv want)" 0.02

fresh "$ARTICLE" 375 812
got="$(printf '%s' "$TRACK" | js)"
echo "info  375 track: $got"
track_checks "AC-4 375"
check "AC-4 375 no horizontal scroll" "" eq "$(kv wide)" false
js <<<"await to(0.5); return 'ok'" >/dev/null
wait_tracking
ab screenshot "$SHOTS_DIR/progress-375.png" >/dev/null 2>&1
errs="$(console_errors)"
check "AC-4 375 zero console errors" "got $errs" eq "$errs" 0

# --- AC-5 + UX laws, per tier: CLS over a full scroll, the only fixed full-width element, nothing else animates ---------
read -r -d '' LAWS <<'JS'
const grab = (type) => new Promise((res) => { const out = []; try { const o = new PerformanceObserver((l) => out.push(...l.getEntries())); o.observe({ type, buffered: true }); setTimeout(() => { out.push(...o.takeRecords()); o.disconnect(); res(out); }, 150); } catch (e) { res([]); } });
await document.fonts.ready;
// Everything that mutates style or class on the prose, or animates over it, while the page scrolls top to bottom.
// "Over" = sharing the prose's columns: the toc's reading mark sits in the aside from 1280 (#190 D1), beside the text.
const over = (el) => { const r = el.getBoundingClientRect(), b = body.getBoundingClientRect(); return r.left < b.right && r.right > b.left; };
let proseMutations = 0, otherAnims = 0;
const mo = new MutationObserver((ms) => { proseMutations += ms.length; });
mo.observe(body, { attributes: true, attributeFilter: ['style', 'class'], subtree: true });
const step = Math.max(200, innerHeight / 2);
for (let y = 0; y <= document.documentElement.scrollHeight; y += step) {
  scrollTo(0, y);
  await frames();
  otherAnims += document.getAnimations().filter((a) => a.effect && a.effect.target && a.effect.target !== fill && a.playState === 'running' && a.effect.target.getBoundingClientRect().height > 0 && (body.contains(a.effect.target) || (a.effect.target.closest('main') && over(a.effect.target)))).length;
}
mo.disconnect();
const shifts = (await grab('layout-shift')).filter((s) => !s.hadRecentInput);
const fixedWide = [...document.querySelectorAll('body *')].filter((e) => { const cs = getComputedStyle(e); return cs.position === 'fixed' && cs.visibility !== 'hidden' && cs.opacity !== '0' && e.getBoundingClientRect().width >= innerWidth * 0.9 && e.getBoundingClientRect().height > 0; });
return [
  'cls=' + shifts.reduce((t, s) => t + s.value, 0).toFixed(4),
  'proseMutations=' + proseMutations, 'otherAnims=' + otherAnims,
  'fixedWide=' + fixedWide.length + ':' + fixedWide.map((e) => e.tagName.toLowerCase() + (fill.parentElement === e ? '(bar)' : '')).join(','),
].join(';');
JS
for tier in "1440 900" "1280 800" "768 1024" "375 812" "320 640"; do
  set -- $tier
  fresh "$ARTICLE" "$1" "$2"
  got="$(printf '%s' "$LAWS" | js)"
  echo "info  $1x$2: $got"
  check "AC-5 $1px CLS stays under 0.05 through a full scroll" "got $(kv cls)" lt "$(kv cls)" 0.05
  check "UX law $1px the bar is the only fixed full-width element" "got $(kv fixedWide)" eq "$(kv fixedWide)" "1:div(bar)"
  check "UX law $1px nothing else animates over the prose while scrolling" "mutations $(kv proseMutations), animations $(kv otherAnims)" eq "$(kv proseMutations)|$(kv otherAnims)" "0|0"
done

# --- motion edge cases (pre-push self-check): taller window, body height change, reload mid-article -----------------------
fresh "$ARTICLE" 1280 800
js <<<"await to(0.5); return 'ok'" >/dev/null
ab set viewport 1280 1200 >/dev/null 2>&1
wait_tracking
got="$(js <<<"await frames(); return 'scale=' + scale().toFixed(3) + ';want=' + want().toFixed(3)")"
check "edge a taller window (1280x1200) re-measures: scrolled position still within 2 points" "$got" near "$(kv scale)" "$(kv want)" 0.02
js <<<"await to(0.75); return 'ok'" >/dev/null
wait_tracking
got="$(js <<<"await frames(); return 'scale=' + scale().toFixed(3) + ';want=' + want().toFixed(3)")"
check "edge a taller window still reads 75% within 2 points" "$got" near "$(kv scale)" "$(kv want)" 0.02

fresh "$ARTICLE" 1280 800
js <<<"await to(0.5); const s = document.createElement('div'); s.id = 'e2e-spacer'; s.style.height = '2400px'; body.append(s); return 'ok'" >/dev/null
js <<<"await to(0.5); return 'ok'" >/dev/null
wait_tracking
got="$(js <<<"await frames(); return 'scale=' + scale().toFixed(3) + ';want=' + want().toFixed(3) + ';range=' + Math.round(geom().range)")"
check "edge the body grows 2400px (an inspect block opening): the bar re-measures" "$got" near "$(kv scale)" "$(kv want)" 0.02
js <<<"document.getElementById('e2e-spacer').remove(); await to(0.5); return 'ok'" >/dev/null
wait_tracking
got="$(js <<<"await frames(); return 'scale=' + scale().toFixed(3) + ';want=' + want().toFixed(3)")"
check "edge the body shrinks back: the bar re-measures" "$got" near "$(kv scale)" "$(kv want)" 0.02

js <<<"await to(0.5); return 'ok'" >/dev/null
ab reload >/dev/null 2>&1
ab wait --load load >/dev/null 2>&1
ab wait --fn "(()=>{const f=document.querySelector('[data-progress-bar]');const m=getComputedStyle(f).transform;return scrollY>0&&m!=='none'&&parseFloat(m.slice(m.indexOf('(')+1))>0.2})()" >/dev/null 2>&1
wait_tracking
got="$(js <<<"return 'scale=' + scale().toFixed(3) + ';want=' + want().toFixed(3) + ';y=' + Math.round(scrollY)")"
check "edge reload mid-article: the restored position shows on the bar" "$got" near "$(kv scale)" "$(kv want)" 0.02

echo "---"
if [ "$failed" = 0 ]; then echo "E02 progress: all checks PASS"; else echo "E02 progress: FAIL"; fi
exit "$failed"
