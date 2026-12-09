#!/usr/bin/env bash
# E01 baseline (#27): LCP, CLS, long tasks, first-load JS and route timings for / and /about on a PRODUCTION build, the
# Lighthouse desktop run, theme-control response time (Doherty), smooth scroll on real pages (AC-90) and a width x input
# mode pass (320, 375, 1024, 1440 by mouse, keyboard, touch, reduced motion). It changes no site code: a bar that fails
# is filed as a bug issue by hand, the script only reports.
# Needs a production server:
#   npm run build && npx next start -p 3101
# Env: BASE_URL (default http://localhost:3101), OUT_DIR (default results/e01/perf), SHOTS_DIR (default results/e01/shots),
#      RUNS (default 3), LIGHTHOUSE (1|0, default 1), CHROME_PATH (default: agent-browser's newest Chrome),
#      SECTIONS (default "jsweight lighthouse vitals theme anchors matrix"; any subset, space separated),
#      bars: LCP_MAX_MS=2000 CLS_MAX=0.05 JS_MAX_KB=180 THEME_MAX_MS=400 RM_LCP_DELTA_MS=300 RM_CLS_DELTA=0.01 ERRORS_MAX=0
# Output: OUT_DIR/e01-<route>.json (every run + median), e01-lighthouse-<route>-<n>.json (full Lighthouse reports),
#         e01-first-load-js.json, e01-theme.json, e01-summary.json, raw.ndjson. Exit 1 when a bar fails.
# No -e: every check prints PASS/FAIL. Numbers are read inside the page (PerformanceObserver), so agent-browser latency
# cannot skew them. Cold = a fresh browser (empty cache); warm = the same page loaded again in that browser.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
OUT_DIR="${OUT_DIR:-results/e01/perf}"
SHOTS_DIR="${SHOTS_DIR:-results/e01/shots}"
RUNS="${RUNS:-3}"
LIGHTHOUSE="${LIGHTHOUSE:-1}"
SECTIONS="${SECTIONS:-jsweight lighthouse vitals theme anchors matrix}"
LCP_MAX_MS="${LCP_MAX_MS:-2000}"
CLS_MAX="${CLS_MAX:-0.05}"
JS_MAX_KB="${JS_MAX_KB:-180}"
THEME_MAX_MS="${THEME_MAX_MS:-400}"
RM_LCP_DELTA_MS="${RM_LCP_DELTA_MS:-300}"
RM_CLS_DELTA="${RM_CLS_DELTA:-0.01}"
ERRORS_MAX="${ERRORS_MAX:-0}"
SESSION="$(agent-browser session id --scope worktree --prefix e01-perf-$$)"
ROUTES="/ /about"
failed=0
mkdir -p "$OUT_DIR" "$SHOTS_DIR"
: >"$OUT_DIR/raw.ndjson"
: >"$OUT_DIR/checks.txt"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name" | tee -a "$OUT_DIR/checks.txt"; else echo "FAIL $name${detail:+: $detail}" | tee -a "$OUT_DIR/checks.txt"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
# Script as arguments or on stdin, run as an async IIFE; one string result out (double quotes stripped: results are k=v text).
ev() { { printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
le() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a<=b)}'; }
near() { awk -v a="$1" -v b="$2" -v t="$3" 'BEGIN{d=a-b;if(d<0)d=-d;exit !(d<=t)}'; } # near <got> <want> <tolerance>
trap 'ab close >/dev/null 2>&1 || true' EXIT
want() { case " $SECTIONS " in *" $1 "*) return 0 ;; *) return 1 ;; esac; }
slug() { case "$1" in /) echo home ;; *) echo "${1#/}" ;; esac; }
kv() { printf '%s' "$1" | tr ';' '\n' | awk -F= -v k="$2" '$1==k{print $2}'; } # kv "a=1;b=2" b -> 2

# Node helpers, one place: median and summary. Called as: node -e "$NODE_LIB" <command> args...
read -r -d '' NODE_LIB <<'JS'
const fs = require('fs');
const [cmd, ...a] = process.argv.slice(1);
const med = (xs) => { const s = xs.filter((x) => Number.isFinite(x)).sort((p, q) => p - q); const n = s.length; return n ? (n % 2 ? s[(n - 1) / 2] : (s[n / 2 - 1] + s[n / 2]) / 2) : NaN; };
const sl = (r) => (r === '/' ? 'home' : String(r).replace(/^\//, '')); // routes travel as slugs: Git Bash rewrites a bare / argument into a Windows path
const rows = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
if (cmd === 'row') { // row <file> k=v;k=v;... : append one run; numbers parsed, the rest stay strings
  const o = {};
  for (const p of a[1].split(';')) { const i = p.indexOf('='); if (i > 0) { const k = p.slice(0, i), v = p.slice(i + 1); o[k] = v !== '' && !isNaN(v) ? Number(v) : v; } }
  fs.appendFileSync(a[0], JSON.stringify(o) + '\n');
} else if (cmd === 'median') { // median <file> <field> <route> <vp> <cache> <media>
  const [f, field, route, vp, cache, media] = a;
  const r = rows(f).filter((x) => x.kind === 'vitals' && sl(x.route) === route && x.vp === vp && x.cache === cache && x.media === media);
  process.stdout.write(String(+med(r.map((x) => x[field])).toFixed(4)) + (r.length ? '' : ''));
} else if (cmd === 'count') {
  const [f, route] = a;
  process.stdout.write(String(rows(f).filter((x) => x.kind === 'vitals' && sl(x.route) === route).length));
} else if (cmd === 'lh') { // lh <report.json> : one line of the numbers we gate on
  const j = JSON.parse(fs.readFileSync(a[0], 'utf8')); const au = j.audits;
  const v = (id) => au[id] && au[id].numericValue;
  process.stdout.write(`lcp=${Math.round(v('largest-contentful-paint'))};cls=${(+v('cumulative-layout-shift')).toFixed(4)};tbt=${Math.round(v('total-blocking-time'))};fcp=${Math.round(v('first-contentful-paint'))};si=${Math.round(v('speed-index'))};score=${j.categories.performance.score};version=${j.lighthouseVersion}`);
} else if (cmd === 'files') { // files <out> : per-route JSON with every run and the median
  const out = a[0];
  const all = rows(out + '/raw.ndjson');
  const fields = ['lcp', 'fcp', 'cls', 'clsScroll', 'tbt', 'longTasks', 'maxTask', 'ttfb', 'dcl', 'load', 'jsKB', 'transferKB', 'errors'];
  for (const route of [...new Set(all.filter((x) => x.kind === 'vitals').map((x) => x.route))]) {
    const rs = all.filter((x) => x.kind === 'vitals' && x.route === route);
    const groups = {};
    for (const r of rs) { const k = `${r.vp}|${r.cache}|${r.media}`; (groups[k] ||= []).push(r); }
    const median = {};
    for (const [k, g] of Object.entries(groups)) { median[k] = {}; for (const f of fields) median[k][f] = +med(g.map((x) => x[f])).toFixed(4); median[k].runs = g.length; }
    const lh = all.filter((x) => x.kind === 'lighthouse' && x.route === route);
    const lhMedian = {}; for (const f of ['lcp', 'cls', 'tbt', 'fcp', 'si', 'score']) lhMedian[f] = +med(lh.map((x) => x[f])).toFixed(4);
    const slug = route === '/' ? 'home' : route.slice(1);
    fs.writeFileSync(`${out}/e01-${slug}.json`, JSON.stringify({ route, generated: new Date().toISOString(), median, runs: rs, lighthouse: { median: lhMedian, runs: lh } }, null, 2));
  }
  const js = all.filter((x) => x.kind === 'jsweight');
  fs.writeFileSync(`${out}/e01-first-load-js.json`, JSON.stringify(js, null, 2));
  const th = all.filter((x) => x.kind === 'theme');
  fs.writeFileSync(`${out}/e01-theme.json`, JSON.stringify({ runs: th, medianMs: Object.fromEntries([...new Set(th.map((x) => x.vp))].map((vp) => [vp, med(th.filter((x) => x.vp === vp).map((x) => x.ms))])) }, null, 2));
} else if (cmd === 'medlh') { // medlh <raw> <route> <field>
  const lh = rows(a[0]).filter((x) => x.kind === 'lighthouse' && sl(x.route) === a[1]);
  process.stdout.write(String(+med(lh.map((x) => x[a[2]])).toFixed(4)));
} else if (cmd === 'medtheme') { // medtheme <raw> <vp>
  process.stdout.write(String(+med(rows(a[0]).filter((x) => x.kind === 'theme' && x.vp === a[1]).map((x) => x.ms)).toFixed(1)));
}
JS
nj() { node -e "$NODE_LIB" "$@"; }

# --- preflight: the server must be up and a production build (a dev server's numbers are meaningless) -------------------
headers="$(curl -s -D - -o /dev/null "$BASE_URL/" 2>/dev/null | tr -d '\r')"
if ! grep -qi '^HTTP/.* 200' <<<"$headers"; then echo "FAIL preflight: $BASE_URL/ is not answering 200. Start: npm run build && npx next start -p 3101"; exit 1; fi
if ! grep -qi '^cache-control:.*s-maxage' <<<"$headers"; then echo "FAIL preflight: $BASE_URL/ is not a production build (dev server). Run next build, then next start."; exit 1; fi
echo "PASS preflight: production build on $BASE_URL (RUNS=$RUNS)"

# --- AC-2: first-load JS per route, gzip bytes the server sends for every script the HTML loads -------------------------
if want jsweight; then
  for route in $ROUTES; do
    html="$(curl -s --compressed "$BASE_URL$route")"
    # <script noModule> is the legacy-browser polyfill: no browser that can run the site's ES modules fetches it, so it is skipped (lead decision, #160)
    srcs="$(printf '%s' "$html" | grep -o '<script[^>]*src="[^"]*"[^>]*>' | grep -iv 'nomodule' | sed 's/.*src="//; s/".*//' | sort -u)"
    total=0 n=0
    for s in $srcs; do
      b="$(curl -s -o /dev/null -H 'Accept-Encoding: gzip' -w '%{size_download}' "$BASE_URL$s")"
      total=$((total + b)) n=$((n + 1))
    done
    kb="$(awk -v t="$total" 'BEGIN{printf "%.1f", t/1024}')"
    nj row "$OUT_DIR/raw.ndjson" "kind=jsweight;route=$route;scripts=$n;gzipBytes=$total;gzipKB=$kb"
    echo "info  first-load JS $route: $n scripts, $kb KB gzip (script tags in the HTML, noModule polyfill skipped; lazy chunks load after hydration, see jsKB in the vitals rows)"
    check "AC-2 first-load JS $route < $JS_MAX_KB KB gzip" "got $kb KB" le "$kb" "$JS_MAX_KB"
  done
fi

# --- AC-1: Lighthouse desktop preset, CPU x2, performance only, RUNS runs per route ----------------------------------------
if want lighthouse && [ "$LIGHTHOUSE" = 1 ]; then
  if [ -z "${CHROME_PATH:-}" ]; then
    CHROME_PATH="$(ls -d "$HOME"/.agent-browser/browsers/chrome-*/chrome.exe 2>/dev/null | sort -V | tail -1)"
  fi
  export CHROME_PATH
  for route in $ROUTES; do
    s="$(slug "$route")"
    for i in $(seq 1 "$RUNS"); do
      f="$OUT_DIR/e01-lighthouse-$s-$i.json"
      npx --yes lighthouse@13.7.0 "$BASE_URL$route" --preset=desktop --throttling.cpuSlowdownMultiplier=2 --only-categories=performance \
        --output=json --output-path="$f" --chrome-flags="--headless=new --no-sandbox" --quiet >/dev/null 2>"$OUT_DIR/lighthouse-$s-$i.err"
      if [ -s "$f" ]; then
        line="$(nj lh "$f")"
        nj row "$OUT_DIR/raw.ndjson" "kind=lighthouse;route=$route;run=$i;$line"
        echo "info  lighthouse $route run $i: $line"
      else
        echo "FAIL lighthouse $route run $i: no report (see $OUT_DIR/lighthouse-$s-$i.err)"; failed=1
      fi
    done
  done
fi

# --- AC-1: agent-browser vitals --------------------------------------------------------------------------------------------
# One page load measured inside the page: LCP, FCP, CLS (load, then after a scroll to the bottom), long tasks, TBT, timings,
# script bytes. Prints k=v;k=v text.
read -r -d '' COLLECT <<'JS'
const settle = (ms) => new Promise((r) => setTimeout(r, ms));
const grab = (type) => new Promise((res) => {
  const out = [];
  try { const o = new PerformanceObserver((l) => out.push(...l.getEntries())); o.observe({ type, buffered: true }); setTimeout(() => { out.push(...o.takeRecords()); o.disconnect(); res(out); }, 120); } catch (e) { res([]); }
});
await settle(2500);
const read = async () => {
  const lcps = await grab('largest-contentful-paint');
  const shifts = (await grab('layout-shift')).filter((s) => !s.hadRecentInput);
  const tasks = await grab('longtask');
  return { lcps, cls: shifts.reduce((t, s) => t + s.value, 0), tasks };
};
const a = await read();
window.scrollTo(0, document.documentElement.scrollHeight);
await settle(900);
const b = await read();
const nav = performance.getEntriesByType('navigation')[0];
const fcp = (performance.getEntriesByName('first-contentful-paint')[0] || {}).startTime || 0;
const lcp = a.lcps.length ? a.lcps[a.lcps.length - 1] : null;
const late = a.tasks.filter((t) => t.startTime >= fcp);
const tbt = late.reduce((t, x) => t + Math.max(0, x.duration - 50), 0);
const js = performance.getEntriesByType('resource').filter((r) => /\.js(\?|$)/.test(r.name));
const all = performance.getEntriesByType('resource');
const el = lcp && lcp.element ? lcp.element.tagName : 'none';
return [
  'lcp=' + (lcp ? Math.round(lcp.startTime) : -1), 'lcpEl=' + el, 'fcp=' + Math.round(fcp),
  'cls=' + a.cls.toFixed(4), 'clsScroll=' + b.cls.toFixed(4),
  'tbt=' + Math.round(tbt), 'longTasks=' + a.tasks.length, 'maxTask=' + Math.round(Math.max(0, ...a.tasks.map((t) => t.duration))),
  'ttfb=' + Math.round(nav.responseStart), 'dcl=' + Math.round(nav.domContentLoadedEventEnd), 'load=' + Math.round(nav.loadEventEnd),
  'jsKB=' + (js.reduce((t, r) => t + r.encodedBodySize, 0) / 1024).toFixed(1), 'jsFiles=' + js.length,
  'transferKB=' + ((nav.transferSize + all.reduce((t, r) => t + r.transferSize, 0)) / 1024).toFixed(1),
].join(';');
JS
console_errors() { # error-level console lines + uncaught page errors since the last clear
  local c e
  c="$(ab console 2>/dev/null | grep -c '^\[error\]')"
  e="$(ab errors --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{process.stdout.write(String(JSON.parse(s).data.errors.length))}catch(e){process.stdout.write('0')}})")"
  echo $((c + e))
}
load_page() { # load_page <url>: a navigation (not a reload) so the HTTP cache applies, then wait for load
  ab open about:blank >/dev/null 2>&1
  ab console --clear >/dev/null 2>&1
  ab errors --clear >/dev/null 2>&1
  ab open "$1" >/dev/null 2>&1 || ab open "$1" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
}
measure() { # measure <route> <w> <h> <cache cold|warm> <media normal|reduced> <run>
  local route="$1" w="$2" h="$3" cache="$4" media="$5" run="$6" out errs
  # Cold = a fresh browser with an empty cache. Its first one or two navigations pay Chrome's own start-up (1-3s of TTFB while
  # curl gets the page in 2ms), so two throwaway requests to a plain-text 404 (no site script, nothing cached) absorb it.
  if [ "$cache" = cold ]; then
    ab close >/dev/null 2>&1; ab open about:blank >/dev/null 2>&1
    ab open "$BASE_URL/_next/static/none.txt" >/dev/null 2>&1; ab open "$BASE_URL/_next/static/none.txt" >/dev/null 2>&1
  fi
  ab set viewport "$w" "$h" >/dev/null 2>&1
  if [ "$media" = reduced ]; then ab set media light reduced-motion >/dev/null 2>&1; else ab set media light >/dev/null 2>&1; fi
  load_page "$BASE_URL$route"
  out="$(printf '%s' "$COLLECT" | ev)"
  errs="$(console_errors)"
  nj row "$OUT_DIR/raw.ndjson" "kind=vitals;route=$route;vp=${w}x${h};cache=$cache;media=$media;run=$run;$out;errors=$errs"
  echo "info  $route ${w}x${h} $cache $media run $run: $out;errors=$errs"
  # A cold run that moved under 100 KB hit a warm cache (the browser did not restart): its numbers are not cold.
  if [ "$cache" = cold ] && ! awk -v t="$(kv "$out" transferKB)" 'BEGIN{exit !(t>=100)}'; then echo "WARN  $route ${w}x${h} cold run $run was served from cache, not cold"; fi
}
if want vitals; then
  for route in $ROUTES; do
    for vp in "1280 800" "375 812"; do
      set -- $vp
      for i in $(seq 1 "$RUNS"); do
        measure "$route" "$1" "$2" cold normal "$i"
        measure "$route" "$1" "$2" warm normal "$i"
      done
    done
    # AC-90: LCP and CLS with reduced motion (smooth scroll and rise off), the comparison run, cold at 1280x800.
    for i in $(seq 1 "$RUNS"); do measure "$route" 1280 800 cold reduced "$i"; done
  done
  ab set media light >/dev/null 2>&1
  for route in $ROUTES; do
    rs="$(slug "$route")"
    for vp in 1280x800 375x812; do
      for cache in cold warm; do
        lcp="$(nj median "$OUT_DIR/raw.ndjson" lcp "$rs" "$vp" "$cache" normal)"
        cls="$(nj median "$OUT_DIR/raw.ndjson" clsScroll "$rs" "$vp" "$cache" normal)"
        errs="$(nj median "$OUT_DIR/raw.ndjson" errors "$rs" "$vp" "$cache" normal)"
        echo "info  median $route $vp $cache: LCP ${lcp}ms CLS $cls errors $errs"
        check "AC-3 LCP $route $vp $cache median < ${LCP_MAX_MS}ms" "got ${lcp}ms" awk -v a="$lcp" -v b="$LCP_MAX_MS" 'BEGIN{exit !(a>=0 && a<b)}'
        check "AC-3 CLS $route $vp $cache median < $CLS_MAX" "got $cls" awk -v a="$cls" -v b="$CLS_MAX" 'BEGIN{exit !(a<b)}'
        check "design.md zero console errors $route $vp $cache" "got $errs" le "$errs" "$ERRORS_MAX"
      done
    done
    if [ "$LIGHTHOUSE" = 1 ] && want lighthouse; then
      lcp="$(nj medlh "$OUT_DIR/raw.ndjson" "$rs" lcp)"
      cls="$(nj medlh "$OUT_DIR/raw.ndjson" "$rs" cls)"
      check "AC-3 Lighthouse LCP $route median < ${LCP_MAX_MS}ms" "got ${lcp}ms" awk -v a="$lcp" -v b="$LCP_MAX_MS" 'BEGIN{exit !(a>=0 && a<b)}'
      check "AC-3 Lighthouse CLS $route median < $CLS_MAX" "got $cls" awk -v a="$cls" -v b="$CLS_MAX" 'BEGIN{exit !(a<b)}'
    fi
    # AC-90: reduced motion must not change LCP or CLS.
    n="$(nj median "$OUT_DIR/raw.ndjson" lcp "$rs" 1280x800 cold normal)" r="$(nj median "$OUT_DIR/raw.ndjson" lcp "$rs" 1280x800 cold reduced)"
    d="$(awk -v a="$n" -v b="$r" 'BEGIN{d=a-b;if(d<0)d=-d;print d}')"
    check "AC-90 LCP $route unchanged by reduced motion (${n}ms vs ${r}ms, within ${RM_LCP_DELTA_MS}ms)" "delta ${d}ms" le "$d" "$RM_LCP_DELTA_MS"
    n="$(nj median "$OUT_DIR/raw.ndjson" clsScroll "$rs" 1280x800 cold normal)" r="$(nj median "$OUT_DIR/raw.ndjson" clsScroll "$rs" 1280x800 cold reduced)"
    d="$(awk -v a="$n" -v b="$r" 'BEGIN{d=a-b;if(d<0)d=-d;printf "%.4f", d}')"
    check "AC-90 CLS $route unchanged by reduced motion ($n vs $r, within $RM_CLS_DELTA)" "delta $d" le "$d" "$RM_CLS_DELTA"
  done
  ab screenshot "$SHOTS_DIR/perf-about-1280.png" >/dev/null 2>&1
fi

# --- Doherty: the theme control answers in < 400ms (click to the next painted frame after data-theme changes) -------------
if want theme; then
  for vp in "1280 800" "375 812"; do
    set -- $vp
    w="$1" h="$2"
    for i in $(seq 1 "$RUNS"); do
      ab close >/dev/null 2>&1; ab open about:blank >/dev/null 2>&1
      ab set viewport "$w" "$h" >/dev/null 2>&1; ab set media light >/dev/null 2>&1
      load_page "$BASE_URL/about"
      if [ "$w" -lt 768 ]; then
        ab wait "[data-menu-button]" >/dev/null 2>&1
        ab wait "[data-menu-sheet] [data-theme-toggle]" >/dev/null 2>&1
        sel='[data-menu-sheet] [data-theme-toggle]'
      else
        ab wait "[data-rail] [data-theme-toggle]" >/dev/null 2>&1 # the menu sheet holds a second, hidden toggle
        sel='[data-rail] [data-theme-toggle]'
      fi
      ev "localStorage.clear();window.__lat=null;
        const el=document.querySelector('$sel');
        el.addEventListener('click',(e)=>{const t0=e.timeStamp;const mo=new MutationObserver(()=>{mo.disconnect();requestAnimationFrame(()=>requestAnimationFrame(()=>{window.__lat=performance.now()-t0}))});mo.observe(document.documentElement,{attributes:true,attributeFilter:['data-theme']})},{capture:true,once:true});return 'armed'" >/dev/null
      if [ "$w" -lt 768 ]; then ab click "[data-menu-button]" >/dev/null 2>&1; ab wait --fn "document.querySelector('[data-menu-sheet]')?.dataset.open==='true'&&document.getAnimations().length===0" >/dev/null 2>&1; fi
      ab click "$sel" >/dev/null 2>&1
      ab wait --fn "window.__lat!=null" >/dev/null 2>&1
      ms="$(ev "return window.__lat==null?-1:Math.round(window.__lat)")"
      nj row "$OUT_DIR/raw.ndjson" "kind=theme;vp=${w}x${h};run=$i;ms=$ms"
      echo "info  theme control ${w}x${h} run $i: ${ms}ms"
    done
    m="$(nj medtheme "$OUT_DIR/raw.ndjson" "${w}x${h}")"
    check "Doherty theme control ${w}x${h} median < ${THEME_MAX_MS}ms" "got ${m}ms" awk -v a="$m" -v b="$THEME_MAX_MS" 'BEGIN{exit !(a>=0 && a<b)}'
  done
fi

# --- AC-90: smooth scroll on real pages, Lenis on ----------------------------------------------------------------------------
# /about is 800px tall (no scroll at 1280x800) and has no in-page link, so the click check adds a link and a 3000px spacer
# by eval; the hash load check uses a 300px-tall window so the shipped page scrolls; the Back check uses the first published article.
if want anchors; then
  top_of() { ev "return Math.round(document.getElementById('$1').getBoundingClientRect().top)"; }
  y() { ev "return Math.round(scrollY)"; }
  # settle <minY>: wait (6 s cap) until scrollY is above minY and has not moved for 300 ms, so a smooth scroll is over
  settle() { ev "const t0=performance.now();let y=-1,t=t0;while(performance.now()-t0<6000){await new Promise(r=>requestAnimationFrame(r));const c=Math.round(scrollY);if(c!==y){y=c;t=performance.now()}else if(c>$1&&performance.now()-t>=300)break}return 'ok'" >/dev/null; }
  lenis_on() { ab wait --fn "document.documentElement.classList.contains('lenis')" >/dev/null 2>&1; }
  ab close >/dev/null 2>&1; ab open about:blank >/dev/null 2>&1; ab set viewport 1280 800 >/dev/null 2>&1; ab set media light >/dev/null 2>&1
  load_page "$BASE_URL/about"
  lenis_on
  check "AC-90 Lenis is on for /about (html.lenis)" "" eq "$(ev "return document.documentElement.classList.contains('lenis')")" true
  off="$(ev "return parseFloat(getComputedStyle(document.getElementById('how-to-read-it')).scrollMarginTop)")"
  ev "const m=document.querySelector('main');const l=document.createElement('a');l.id='fx-link';l.href='#how-to-read-it';l.textContent='to heading';l.style.cssText='display:block;height:44px';m.prepend(l);const s=document.createElement('div');s.id='fx-spacer';s.style.height='3000px';m.append(s);return 'ok'" >/dev/null
  ab click "#fx-link" >/dev/null 2>&1
  settle 0
  got="$(top_of how-to-read-it)"
  check "AC-90 clicked heading link lands at --anchor-offset (${off}px) +-2" "heading top $got" near "$got" "$off" 2
  check "AC-90 the click scrolled the page and put the hash in the URL" "scrollY $(y), url $(ab get url 2>/dev/null)" eq "$(ev "return (scrollY>0)+'|'+location.hash")" "true|#how-to-read-it"
  ab screenshot "$SHOTS_DIR/perf-about-anchor-1280.png" >/dev/null 2>&1
  # hash load: a short window, so the shipped /about has room to scroll
  ab open about:blank >/dev/null 2>&1; ab set viewport 1280 300 >/dev/null 2>&1
  ab open "$BASE_URL/about#where-the-projects-live" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  lenis_on
  settle 0
  got="$(top_of where-the-projects-live)"
  check "AC-90 loading /about#where-the-projects-live lands at --anchor-offset (${off}px) +-2" "heading top $got, scrollY $(y), page $(ev "return document.documentElement.scrollHeight")px" near "$got" "$off" 2
  # Back: scroll 600 on a tall real route (800 viewport + 600 + 100 needs 1500), leave by a full navigation, come back
  first="$(curl -s "$BASE_URL/search-index.json" | node -e 'let s="";process.stdin.on("data",d=>s+=d).on("end",()=>console.log(JSON.parse(s).records.find((r)=>r.kind==="article").slug))')"
  ab open about:blank >/dev/null 2>&1; ab set viewport 1280 800 >/dev/null 2>&1
  ab open "$BASE_URL/writing/$first" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  lenis_on
  tall="$(ev "return document.documentElement.scrollHeight")"
  if [ "$tall" -ge 1500 ] 2>/dev/null; then
    ev "window.scrollTo(0,600);return 'ok'" >/dev/null
    settle 500
    before="$(y)"
    ab open "$BASE_URL/about" >/dev/null 2>&1; ab wait --load load >/dev/null 2>&1
    ab back >/dev/null 2>&1; ab wait --load load >/dev/null 2>&1
    settle 0
    got="$(y)"
    check "AC-90 scroll 600, open /about, Back: scrollY 600 +-2" "before $before, after $got" near "$got" 600 2
  else
    check "AC-90 Back check page /writing/$first is tall" "scrollHeight $tall" eq 1 0
  fi
fi

# --- AC-4 (OKR-3): 320, 375, 1024, 1440 by mouse, keyboard, touch, reduced motion ----------------------------------------------
# One flow per width and mode: from /, reach /about through the nav (rail from 768px, Menu sheet below), then read: page
# is /about, article present, no horizontal overflow, zero console errors, focus ring visible on the keyboard path.
if want matrix; then
  go_about() { # go_about <mode>
    local mode="$1" sel
    if [ "$W" -lt 768 ]; then
      case "$mode" in
        keyboard) ab focus "[data-menu-button]" >/dev/null 2>&1; ab press Enter >/dev/null 2>&1 ;;
        touch) ab tap "[data-menu-button]" >/dev/null 2>&1 ;;
        *) ab click "[data-menu-button]" >/dev/null 2>&1 ;;
      esac
      sleep 0.7
      sel='[data-menu-sheet] [data-nav-link][href="/about"]'
    else
      sel='[data-rail] [data-nav-link][href="/about"]' # the Menu sheet holds a second, hidden link
    fi
    case "$mode" in
      keyboard) ab focus "$sel" >/dev/null 2>&1; ab press Enter >/dev/null 2>&1 ;;
      touch) ab tap "$sel" >/dev/null 2>&1 ;;
      *) ab click "$sel" >/dev/null 2>&1 ;;
    esac
    ab wait "[data-about]" >/dev/null 2>&1
  }
  for W in 320 375 1024 1440; do
    H=$([ "$W" -lt 768 ] && echo 812 || echo 800)
    for mode in mouse keyboard touch reduced-motion; do
      ab close >/dev/null 2>&1; ab open about:blank >/dev/null 2>&1
      ab set viewport "$W" "$H" >/dev/null 2>&1
      if [ "$mode" = reduced-motion ]; then ab set media light reduced-motion >/dev/null 2>&1; else ab set media light >/dev/null 2>&1; fi
      load_page "$BASE_URL/"
      ab wait --fn "!!document.querySelector('[data-nav-link]')" >/dev/null 2>&1
      ov0="$(ev "return document.documentElement.scrollWidth<=innerWidth")"
      go_about "$mode"
      got="$(ev "const ring=document.activeElement&&document.activeElement!==document.body?getComputedStyle(document.activeElement).outlineStyle:'none';return location.pathname+'|'+document.querySelectorAll('[data-about]').length+'|'+(document.documentElement.scrollWidth<=innerWidth)+'|'+ring")"
      errs="$(console_errors)"
      path="${got%%|*}"; rest="${got#*|}"
      check "AC-4 ${W}px $mode: / is not wider than the window" "" eq "$ov0" true
      check "AC-4 ${W}px $mode: nav reaches /about, article rendered, no sideways scroll" "got $got" eq "$path|${rest%|*}" "/about|1|true"
      check "AC-4 ${W}px $mode: zero console errors" "got $errs" le "$errs" "$ERRORS_MAX"
      if [ "$mode" = reduced-motion ]; then
        check "AC-4 ${W}px reduced-motion: no running animations on /about" "" eq "$(ev "return document.getAnimations().filter(a=>a.playState==='running'&&a.effect&&a.effect.getComputedTiming().duration>0&&a.effect.getComputedTiming().iterations!==Infinity).length")" 0
      fi
      [ "$W" = 375 ] && [ "$mode" = touch ] && ab screenshot "$SHOTS_DIR/perf-about-375-touch.png" >/dev/null 2>&1
    done
  done
  ab set media light >/dev/null 2>&1
fi

nj files "$OUT_DIR"
echo "---"
echo "raw numbers: $OUT_DIR (e01-home.json, e01-about.json, e01-lighthouse-*.json, e01-first-load-js.json, e01-theme.json)"
if [ "$failed" = 0 ]; then echo "E01 perf: all checks PASS"; else echo "E01 perf: FAIL ($(grep -c '^FAIL' "$OUT_DIR/checks.txt") checks)"; fi
exit "$failed"
