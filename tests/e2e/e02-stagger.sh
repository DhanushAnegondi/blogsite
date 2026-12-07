#!/usr/bin/env bash
# E02 article h1 and summary stagger (#52): AC-1 keyframes (translateY 8px to 0, 400ms, 20ms offsets, at most 10), AC-2 opacity
# never animated and the text painted at first paint, AC-3 accessible name, AC-4 no stagger on h2/h3, AC-5 reduced motion.
# Run against the fixtures. A production server gives the real vitals (the LCP time bar applies only there):
#   CONTENT_DIR=tests/fixtures/content npm run build && CONTENT_DIR=tests/fixtures/content npx next start -p 3104
# A dev server (`npm run dev -- -p 3104` with the same CONTENT_DIR) is enough for every other check.
# Env: BASE_URL (default http://localhost:3104), SHOTS_DIR (default results/e02/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3104}"
SHOTS_DIR="${SHOTS_DIR:-results/e02/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e02-stagger)"
ARTICLE=/writing/uj1-fixture
TITLE="Streaming trades through one laptop"
failed=0
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { { printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
kv() { printf '%s' "$got" | tr ';' '\n' | awk -F= -v k="$1" '$1==k{print $2}'; }
eq() { [ "$1" = "$2" ]; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <path> <width> <height> [reduced]: a new page load at that size
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" "$3" >/dev/null 2>&1
  if [ "${4:-}" = reduced ]; then ab set media light reduced-motion >/dev/null 2>&1; else ab set media light >/dev/null 2>&1; fi
  ab console --clear >/dev/null 2>&1
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait "[data-article-body] p" >/dev/null 2>&1
}

headers="$(curl -s -D - -o /dev/null "$BASE_URL$ARTICLE" 2>/dev/null | tr -d '\r')"
if ! printf '%s' "$headers" | grep -qi '^HTTP/.* 200'; then echo "FAIL preflight: $BASE_URL$ARTICLE is not 200. Start a server on CONTENT_DIR=tests/fixtures/content (header of this file)."; exit 1; fi
if printf '%s' "$headers" | grep -qi '^cache-control:.*s-maxage'; then PROD=1; else PROD=0; fi
echo "info  server: $([ "$PROD" = 1 ] && echo production || echo dev)"

# One probe for the page as it stands. Replay = remove the animation and put it back, so the keyframes start again and
# getAnimations() lists them (a finished backwards-fill animation is no longer listed, so the load itself cannot be read).
read -r -d '' PROBE <<'JS'
const h1 = document.querySelector('h1');
const summary = document.querySelector('h1 ~ p');
const words = (el) => [...el.querySelectorAll('[data-stagger] > span')];
const all = [...words(h1), ...words(summary)];
const css = (el) => getComputedStyle(el);
const before = {
  names: [...new Set(all.map((w) => css(w).animationName))].join('|'),
  opacities: [...new Set(all.map((w) => css(w).opacity))].join('|'),
  displays: [...new Set(all.map((w) => css(w).display))].join('|'),
};
for (const w of all) w.style.animation = 'none';
void document.body.offsetWidth;
for (const w of all) w.style.animation = '';
const anims = document.getAnimations().filter((a) => all.includes(a.effect && a.effect.target));
const info = (el) => {
  const ws = words(el);
  const mine = ws.map((w) => anims.find((a) => a.effect.target === w)).filter(Boolean);
  const kf = mine.flatMap((a) => a.effect.getKeyframes());
  const props = [...new Set(kf.flatMap((k) => Object.keys(k)).filter((k) => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)))].sort().join(',');
  const delays = mine.map((a) => a.effect.getTiming().delay);
  return {
    words: ws.length, anims: mine.length, props,
    from: mine[0] ? String(mine[0].effect.getKeyframes()[0].transform) : 'none',
    to: mine[0] ? String(mine[0].effect.getKeyframes().slice(-1)[0].transform) : 'none',
    dur: [...new Set(mine.map((a) => a.effect.getTiming().duration))].join('|'),
    ease: [...new Set(ws.map((w) => css(w).animationTimingFunction))].join('|'),
    fill: [...new Set(ws.map((w) => css(w).animationFillMode))].join('|'),
    delays: delays.join(','), distinct: new Set(delays).size, max: delays.length ? Math.max(...delays) : -1,
    step: delays.length > 1 ? delays[1] - delays[0] : -1,
    midTransform: ws[0] ? css(ws[0]).transform : 'none',
  };
};
const a = info(h1), b = info(summary);
const entries = (type) => new Promise((res) => { const out = []; try { const o = new PerformanceObserver((l) => out.push(...l.getEntries())); o.observe({ type, buffered: true }); setTimeout(() => { out.push(...o.takeRecords()); o.disconnect(); res(out); }, 150); } catch (e) { res([]); } });
const lcps = await entries('largest-contentful-paint');
const lcp = lcps[lcps.length - 1];
const el = lcp && lcp.element;
const shifts = (await entries('layout-shift')).filter((s) => !s.hadRecentInput);
const body = document.querySelector('[data-article-body]');
return [
  'containers=' + document.querySelectorAll('[data-stagger]').length,
  'h1Text=' + h1.textContent, 'sumText=' + summary.textContent,
  'bodyStagger=' + body.querySelectorAll('[data-stagger]').length,
  'headStagger=' + document.querySelectorAll('h2 [data-stagger], h3 [data-stagger], h2[data-stagger], h3[data-stagger]').length,
  'headAnims=' + document.getAnimations().filter((x) => x.effect && x.effect.target && x.effect.target.closest && x.effect.target.closest('h2, h3')).length,
  'names=' + before.names, 'opacities=' + before.opacities, 'displays=' + before.displays,
  'h1Words=' + a.words, 'h1Anims=' + a.anims, 'h1Props=' + a.props, 'h1From=' + a.from, 'h1To=' + a.to, 'h1Dur=' + a.dur, 'h1Ease=' + a.ease, 'h1Fill=' + a.fill,
  'h1Delays=' + a.delays, 'h1Step=' + a.step, 'h1Mid=' + a.midTransform,
  'sumWords=' + b.words, 'sumAnims=' + b.anims, 'sumProps=' + b.props, 'sumDistinct=' + b.distinct, 'sumMax=' + b.max, 'sumStep=' + b.step,
  'h1Opacity=' + css(h1).opacity + '/' + css(summary).opacity,
  'lcp=' + (!el ? 'none' : el === h1 || h1.contains(el) ? 'h1' : el.tagName.toLowerCase()), 'lcpMs=' + (lcp ? Math.round(lcp.startTime) : -1),
  'cls=' + shifts.reduce((t, s) => t + s.value, 0).toFixed(4),
  'wide=' + (document.documentElement.scrollWidth > innerWidth),
].join(';');
JS

# --- the server HTML carries the words, so the h1 paints before any script (Doherty) -----------------------------------
html="$(curl -s "$BASE_URL$ARTICLE")"
h1html="$(printf '%s' "$html" | grep -o '<h1[^>]*>.*</h1>' | head -1)"
h1plain="$(printf '%s' "$h1html" | sed 's/<[^>]*>//g')"
check "AC-2 server HTML has the h1 text (no JavaScript needed to see it)" "got '$h1plain'" eq "$h1plain" "$TITLE"
check "AC-1 server HTML wraps every h1 word in its own span" "got $(printf '%s' "$h1html" | grep -o '<span' | wc -l) spans" eq "$(printf '%s' "$h1html" | grep -o '<span' | wc -l | tr -d ' ')" "$(( $(printf '%s' "$TITLE" | wc -w) + 1 ))"
check "AC-2 server HTML never sets opacity or visibility on the h1 words" "" eq "$(printf '%s' "$h1html" | grep -ci 'opacity\|visibility\|hidden')" 0

# The browser's very first page load pays for launching Chrome (LCP read 3 to 12s on it), which says nothing about the page.
fresh "$ARTICLE" 1280 800

for tier in "1280 800" "375 812"; do
  set -- $tier
  tag="${1}px"
  fresh "$ARTICLE" "$1" "$2"
  got="$(printf '%s' "$PROBE" | ev)"
  echo "info  $tag: $got"
  check "AC-1 $tag two staggered blocks only: the h1 and its summary" "got $(kv containers)" eq "$(kv containers)" 2
  check "AC-1 $tag h1: one animation per word ($(printf '%s' "$TITLE" | wc -w))" "words $(kv h1Words), animations $(kv h1Anims)" eq "$(kv h1Words)|$(kv h1Anims)" "5|5"
  check "AC-1 $tag h1 keyframes touch transform only" "got $(kv h1Props)" eq "$(kv h1Props)" transform
  check "AC-1 $tag h1 rises translateY(8px) to 0" "from $(kv h1From) to $(kv h1To)" eq "$(kv h1From)|$(kv h1To)" "translateY(8px)|translateY(0px)"
  check "AC-1 $tag h1 duration is 400ms on the site curve" "got $(kv h1Dur) $(kv h1Ease)" eq "$(kv h1Dur)|$(kv h1Ease)" "400|cubic-bezier(0.23, 1, 0.32, 1)"
  check "AC-1 $tag h1 word offsets are 0,20,40,60,80ms" "got $(kv h1Delays)" eq "$(kv h1Delays)" "0,20,40,60,80"
  check "AC-1 $tag summary: one animation per word, transform only" "words $(kv sumWords), animations $(kv sumAnims), props $(kv sumProps)" eq "$(kv sumWords)|$(kv sumAnims)|$(kv sumProps)" "$(kv sumWords)|$(kv sumWords)|transform"
  check "AC-1 $tag summary has at most 10 offsets, 20ms apart, the last 180ms" "distinct $(kv sumDistinct), max $(kv sumMax), step $(kv sumStep)" eq "$(kv sumDistinct)|$(kv sumMax)|$(kv sumStep)" "10|180|20"
  check "AC-1 $tag the first word starts 8px low (transform in effect on replay)" "got $(kv h1Mid)" eq "$(kv h1Mid)" "matrix(1, 0, 0, 1, 0, 8)"
  check "AC-2 $tag no word has opacity below 1 and the blocks are opacity 1" "got $(kv opacities) / $(kv h1Opacity)" eq "$(kv opacities)|$(kv h1Opacity)" "1|1/1"
  check "AC-2 $tag the first-paint LCP is the h1 or a paragraph (text, and the probe returned data)" "got $(kv lcp)" eq "$([[ "$(kv lcp)" =~ ^(h1|p)$ ]] && echo ok)" ok
  [ "$PROD" = 1 ] && check "AC-2 $tag LCP under 2000ms" "got $(kv lcpMs)ms" eq "$(awk -v a="$(kv lcpMs)" 'BEGIN{print (a>=0 && a<2000) ? "ok" : "slow"}')" ok
  check "AC-2 $tag CLS is 0 (transform only)" "got $(kv cls)" eq "$(kv cls)" 0.0000
  check "AC-4 $tag no stagger in the prose, no animation on any h2/h3" "body $(kv bodyStagger), heading $(kv headStagger), anims $(kv headAnims)" eq "$(kv bodyStagger)|$(kv headStagger)|$(kv headAnims)" "0|0|0"
  check "AC-3 $tag h1 text is the full title, once" "got '$(kv h1Text)'" eq "$(kv h1Text)" "$TITLE"
  check "design.md $tag no horizontal scroll" "" eq "$(kv wide)" false
done

# --- AC-3: the accessibility tree names the h1 with the whole title -----------------------------------------------------
fresh "$ARTICLE" 1280 800
snap="$(ab snapshot 2>/dev/null)"
check "AC-3 snapshot: heading level 1 named with the full title" "" eq "$(printf '%s' "$snap" | grep -c "heading \"$TITLE\" \[.*level=1")" 1
# Scoped to the h1's subtree: the breadcrumb's last crumb names the page with the whole title (#2), which is not the h1.
h1tree="$(printf '%s' "$snap" | awk -v t="heading \"$TITLE\" [" 'i && match($0,/^ */) && RLENGTH<=d {exit} i {print} index($0,t) && /level=1/ {i=1; match($0,/^ */); d=RLENGTH}')"
check "AC-3 snapshot: the line is read once (one node per word, no hidden second copy)" "" eq "$(printf '%s' "$h1tree" | grep -c 'StaticText "Streaming"$')|$(printf '%s' "$h1tree" | grep -c "StaticText \"$TITLE\"")|$(printf '%s' "$snap" | grep -c 'StaticText "Streaming"$')" "1|0|1"
ab screenshot "$SHOTS_DIR/stagger-1280.png" >/dev/null 2>&1
fresh "$ARTICLE" 375 812
ab screenshot "$SHOTS_DIR/stagger-375.png" >/dev/null 2>&1
echo "info  shots: $SHOTS_DIR/stagger-1280.png $SHOTS_DIR/stagger-375.png"

# --- AC-5: reduced motion renders the final state at once ---------------------------------------------------------------
fresh "$ARTICLE" 1280 800 reduced
read -r -d '' REDUCED <<'JS'
const all = [...document.querySelectorAll('h1 [data-stagger] > span, h1 ~ p [data-stagger] > span')];
const css = (el) => getComputedStyle(el);
for (const w of all) w.style.animation = 'none';
void document.body.offsetWidth;
for (const w of all) w.style.animation = '';
return [
  'media=' + matchMedia('(prefers-reduced-motion: reduce)').matches, 'words=' + all.length,
  'names=' + [...new Set(all.map((w) => css(w).animationName))].join('|'),
  'transforms=' + [...new Set(all.map((w) => css(w).transform))].join('|'),
  'opacities=' + [...new Set(all.map((w) => css(w).opacity))].join('|'),
  'anims=' + document.getAnimations().filter((a) => all.includes(a.effect && a.effect.target)).length,
  'text=' + document.querySelector('h1').textContent,
].join(';');
JS
got="$(printf '%s' "$REDUCED" | ev)"
echo "info  reduced: $got"
check "AC-5 reduced motion is on" "" eq "$(kv media)" true
check "AC-5 every word has no animation and no transform, even on a replay" "names $(kv names), transforms $(kv transforms), anims $(kv anims)" eq "$(kv names)|$(kv transforms)|$(kv anims)" "none|none|0"
check "AC-5 the text is whole and opaque" "text '$(kv text)', opacity $(kv opacities)" eq "$(kv text)|$(kv opacities)" "$TITLE|1"
check "AC-5 words exist (the check is not vacuous)" "got $(kv words)" eq "$([ "$(kv words)" -ge 20 ] && echo ok)" ok

echo "---"
if [ "$failed" = 0 ]; then echo "E02 stagger: all checks PASS"; else echo "E02 stagger: FAIL"; fi
exit "$failed"
