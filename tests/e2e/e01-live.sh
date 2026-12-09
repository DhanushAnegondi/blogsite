#!/usr/bin/env bash
# E01 live flows on the real site (replaces the dev-harness scripts e01-theme, e01-tooltip, e01-rise; their routes are gone):
#   theme   click / Enter flip, stored choice wins over the OS, OS default writes nothing, reduced motion still switches
#   tooltip hover opens in the same frame, A -> B hand-off slides without closing, Esc closes and keeps focus, reduced motion
#           jumps, a touch tap shows nothing                (search button -> theme control, both in the rail's one group)
#   press   a held index row scales 0.97 and the lens grows in 150ms and shrinks in 180ms; reduced motion shows neither
#   rise    index rows entirely below the fold rise 10px + fade in 200ms on the site ease, 40ms apart, once; rows in view at
#           first paint never animate; Tab onto a hidden row shows it in the focus frame; reduced motion leaves rows static
# Needs a dev or production server on the repo content (4 index rows; the rise section shrinks the window so rows fall below it):
#   npm run dev -- -p 3101        (or: npm run build && npx next start -p 3101)
# Env: BASE_URL (default http://localhost:3101), SHOTS_DIR (default results/e01/shots), SECTIONS (default "theme tooltip press rise").
# No -e: every check prints PASS/FAIL. Timings are read inside the page (rAF sampler + event timestamps), so agent-browser
# latency cannot skew them. GSAP is JS-driven (getAnimations() is empty), so the rise sampler reads computed transform and opacity.
# shortcut: the old text-selection-hides-the-lens check is not ported (index rows are links, a drag starts a link drag, not a
# selection); press-lens-logic.ts is covered by tests/e01/press-lens.test.ts.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e01/shots}"
SECTIONS="${SECTIONS:-theme tooltip press rise}"
SESSION="$(agent-browser session id --scope worktree --prefix e01-live-$$)"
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
le() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a<=b)}'; }
ge() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a>=b)}'; }
want() { case " $SECTIONS " in *" $1 "*) return 0 ;; *) return 1 ;; esac; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

TOGGLE='[data-rail] [data-theme-toggle]'
SEARCH='[data-rail] [data-search]'
SURF="document.querySelector('[data-tooltip-surface]')"
LIGHT="rgb(252, 252, 252)"
DARK="rgb(17, 17, 17)"

# fresh <w> <h> <media...>: clear storage, set the OS media, load / (the first navigation after a compile can abort)
fresh() {
  local w="$1" h="$2"
  shift 2
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$w" "$h" >/dev/null 2>&1
  ab set media "$@" >/dev/null 2>&1
  ab open "$BASE_URL/" >/dev/null 2>&1 || ab open "$BASE_URL/" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ev "localStorage.clear();return 'ok'" >/dev/null
  ab open "$BASE_URL/" >/dev/null 2>&1 || ab open "$BASE_URL/" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  if [ "$w" -ge 1024 ]; then ab wait "$TOGGLE" >/dev/null 2>&1; fi # the rail control mounts after hydration
  ab wait "[data-index-row]" >/dev/null 2>&1
}
bg() { ev "return getComputedStyle(document.body).backgroundColor"; }
stored() { ev "return localStorage.getItem('theme') || 'none'"; }
attr() { ev "return document.documentElement.dataset.theme"; }
center() { ev "const r=document.querySelector('$1').getBoundingClientRect();return Math.round(r.left+r.width/2)+' '+Math.round(r.top+r.height/2)"; }
settle() { sleep 0.7; }

# Rows in a press are links: keep a held press from navigating away when the pointer comes up.
NOCLICK="document.addEventListener('click',(e)=>e.preventDefault(),true);"

# ---- theme ---------------------------------------------------------------------------------------------------------
if want theme; then
  fresh 1280 800 light
  check "OS light, nothing stored: light background" "got $(bg)" eq "$(bg)" "$LIGHT"
  ab click "$TOGGLE" >/dev/null 2>&1
  sleep 0.3
  check "click: background goes dark" "got $(bg)" eq "$(bg)" "$DARK"
  check "click: localStorage.theme is dark" "got $(stored)" eq "$(stored)" dark
  ab focus "$TOGGLE" >/dev/null 2>&1
  ab press Enter >/dev/null 2>&1
  sleep 0.3
  check "Enter: background goes light" "got $(bg)" eq "$(bg)" "$LIGHT"
  check "Enter: localStorage.theme is light" "got $(stored)" eq "$(stored)" light
  got="$(ev "const b=document.querySelector('$TOGGLE');const t0=performance.now();b.click();
await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
return (performance.now()-t0).toFixed(0)+'/'+getComputedStyle(document.body).backgroundColor")"
  check "Doherty: switch painted within 400ms of activation" "got $got" le "${got%%/*}" 400
  check "Doherty: the click flipped light to dark" "got $got" eq "${got#*/}" "$DARK"
  ab open "$BASE_URL/" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  check "reload keeps dark (stored wins over light OS)" "got $(attr)/$(bg)" eq "$(attr)/$(bg)" "dark/$DARK"
  got="$(ev "const h=document.documentElement.outerHTML;const head=h.indexOf('<script');return head>-1&&head<h.indexOf('<body')?'inline-head-script':'missing'")"
  check "no flash: the theme script runs in <head>, before the body" "got $got" eq "$got" inline-head-script

  fresh 1280 800 dark
  check "OS dark, nothing stored: dark on load" "got $(attr)/$(bg)" eq "$(attr)/$(bg)" "dark/$DARK"
  check "following the OS writes nothing to storage" "got $(stored)" eq "$(stored)" none

  fresh 1280 800 dark reduced-motion
  ab click "$TOGGLE" >/dev/null 2>&1
  sleep 0.1
  check "reduced motion: the switch still happens at once" "got $(bg)" eq "$(bg)" "$LIGHT"
fi

# ---- tooltip (search -> theme control share one surface) -----------------------------------------------------------
if want tooltip; then
  fresh 1280 800 dark
  ev "const s=$SURF;window.__tt={over:[],key:[],open:[],samples:[]};
document.addEventListener('pointerover',e=>__tt.over.push(e.timeStamp),true);
document.addEventListener('keydown',e=>__tt.key.push(e.timeStamp),true);
new MutationObserver(()=>{if(s.dataset.state==='open')__tt.open.push(performance.now())}).observe(s,{attributes:true,attributeFilter:['data-state']});
(function f(){const r=s.getBoundingClientRect();__tt.samples.push([performance.now(),r.left,+getComputedStyle(s).opacity,s.dataset.state==='open']);requestAnimationFrame(f)})();
return 'ok'" >/dev/null
  clear_probe() { ev "__tt.over=[];__tt.key=[];__tt.open=[];__tt.samples=[];return 'ok'" >/dev/null; }

  got="$(ev "return document.querySelectorAll('[data-tooltip-surface]').length")"
  check "exactly one tooltip surface" "got $got" eq "$got" 1
  got="$(ev "return $SURF.dataset.state+'/'+getComputedStyle($SURF).visibility")"
  check "rest: surface closed and hidden" "got $got" eq "$got" "closed/hidden"

  clear_probe
  ab hover "$SEARCH" >/dev/null 2>&1
  settle
  # Frame-based: the rule is "same frame, no added delay", so count animation frames from pointerover to the first open sample.
  delay="$(ev "const o=__tt.over.at(-1),s=__tt.samples,a=s.findIndex(x=>x[0]>=o),n=s.findIndex(x=>x[0]>=o&&x[3]);return a<0||n<0?-1:n-a")"
  check "hover opens within 2 animation frames of pointerover" "opened ${delay} frames after" le "$delay" 2
  check "hover delay was measured" "no open frame sampled" ge "$delay" 0
  got="$(ev "const t=document.querySelector('$SEARCH');return t.getAttribute('aria-describedby')===$SURF.id&&$SURF.getAttribute('role')")"
  check "aria-describedby points at the role=tooltip surface" "got $got" eq "$got" tooltip
  got="$(ev "return $SURF.querySelector('[data-active]').innerText.replace(/\s+/g,' ').trim().split(' ')[0]")"
  check "label shown for the search button" "got $got" eq "$got" Search
  ab screenshot "$SHOTS_DIR/live-tooltip-open-1280.png" >/dev/null 2>&1

  # Hand-off: search -> theme keeps opacity at 1 (no close, no reopen) and the surface travels, not jumps.
  clear_probe
  ab hover "$TOGGLE" >/dev/null 2>&1
  settle
  got="$(ev "const o=__tt.over.at(-1),s=__tt.samples.filter(x=>x[0]>=o);return Math.min(...s.map(x=>x[2])).toFixed(2)")"
  check "hand-off keeps opacity 1 (no close, 0ms)" "min opacity $got" eq "$got" "1.00"
  got="$(ev "const o=__tt.over.at(-1),s=__tt.samples.filter(x=>x[0]>=o);return new Set(s.map(x=>Math.round(x[1]))).size>3?'slides':'jumps'")"
  check "hand-off slides across several frames" "got $got" eq "$got" slides
  settle_ms="$(ev "const o=__tt.over.at(-1),s=__tt.samples.filter(x=>x[0]>=o),end=s.at(-1)[1],i=s.findIndex(x=>Math.abs(x[1]-end)<0.5);return i<0?-1:(s[i][0]-o).toFixed(0)")"
  check "hand-off settles inside the 400ms reflow window" "settled after ${settle_ms}ms" le "$settle_ms" 420
  check "hand-off is not instant" "settled after ${settle_ms}ms" ge "$settle_ms" 120

  ab mouse move 700 600 >/dev/null 2>&1
  settle
  got="$(ev "return $SURF.dataset.state+'/'+getComputedStyle($SURF).visibility")"
  check "leave closes and hides" "got $got" eq "$got" "closed/hidden"

  # Keyboard: focus opens in the same frame, Esc closes and keeps focus.
  ab focus "$SEARCH" >/dev/null 2>&1
  ab press Tab >/dev/null 2>&1
  ab press Shift+Tab >/dev/null 2>&1
  settle
  got="$(ev "return document.activeElement.hasAttribute('data-search')+'/'+$SURF.dataset.state")"
  check "keyboard focus on the search button opens its tooltip" "got $got" eq "$got" "true/open"
  ab press Escape >/dev/null 2>&1
  settle
  got="$(ev "return $SURF.dataset.state+'/'+document.activeElement.hasAttribute('data-search')")"
  check "Esc closes the tooltip and focus stays" "got $got" eq "$got" "closed/true"

  # Reduced motion: no slide, no fade.
  fresh 1280 800 dark reduced-motion
  ev "const s=$SURF;window.__tt={over:[],samples:[]};
document.addEventListener('pointerover',e=>__tt.over.push(e.timeStamp),true);
(function f(){const r=s.getBoundingClientRect();__tt.samples.push([performance.now(),r.left,+getComputedStyle(s).opacity]);requestAnimationFrame(f)})();
return 'ok'" >/dev/null
  ab hover "$SEARCH" >/dev/null 2>&1
  settle
  ev "__tt.over=[];__tt.samples=[];return 'ok'" >/dev/null
  ab hover "$TOGGLE" >/dev/null 2>&1
  settle
  got="$(ev "const o=__tt.over.at(-1),s=__tt.samples.filter(x=>x[0]>=o);return new Set(s.map(x=>Math.round(x[1]))).size")"
  check "reduced motion: hand-off is one jump, no slide" "distinct positions $got" le "$got" 2

  # Touch: a tap opens nothing; the control keeps its aria-label (phone: the top bar's controls).
  ab set device "iPhone 14" >/dev/null 2>&1
  ab open "$BASE_URL/" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait "[data-search]" >/dev/null 2>&1
  ab tap "[data-search]" >/dev/null 2>&1
  settle
  got="$(ev "return $SURF.dataset.state+'/'+getComputedStyle($SURF).visibility")"
  check "touch: tap shows no tooltip" "got $got" eq "$got" "closed/hidden"
fi

# ---- press lens (index rows are [data-press]) ----------------------------------------------------------------------
if want press; then
  fresh 1280 800 dark
  ev "$NOCLICK
const sc=(el)=>{const s=getComputedStyle(el);const m=s.transform==='none'?1:parseFloat(s.transform.slice(7));const p=s.scale==='none'?1:parseFloat(s.scale);return +(m*p).toFixed(4)};
const row=document.querySelector('[data-index-row]'),lens=document.querySelector('[data-press-lens]'),disp=document.querySelector('feDisplacementMap');
window.__sc=sc;window.__p={down:0,up:0,grown:0,rowSettled:0,shrunk:0};
document.addEventListener('pointerdown',()=>{__p.down=performance.now()},true);
document.addEventListener('pointerup',()=>{__p.up=performance.now()},true);
(function f(){const now=performance.now(),s=sc(row),d=parseFloat(disp.getAttribute('scale'));
 if(__p.down&&!__p.up){ if(!__p.rowSettled&&s<=0.9705)__p.rowSettled=now-__p.down; if(!__p.grown&&d>=23.99)__p.grown=now-__p.down; }
 if(__p.up){ if(!__p.shrunk&&lens.hidden)__p.shrunk=now-__p.up; }
 requestAnimationFrame(f)})();
return 'ok'" >/dev/null
  pos="$(center '[data-index-row]')"
  ab mouse move ${pos% *} ${pos#* } >/dev/null 2>&1
  ab mouse down >/dev/null 2>&1
  sleep 0.4
  got="$(ev "return __sc(document.querySelector('[data-index-row]'))+'/'+document.querySelector('[data-press-lens]').hidden")"
  check "held: row at scale 0.97, lens visible" "got scale/hidden $got" eq "$got" "0.97/false"
  got="$(ev "return __p.grown.toFixed(0)")"
  check "lens grows in 150ms (+-30): lower" "took ${got}ms" ge "$got" 120
  check "lens grows in 150ms (+-30): upper" "took ${got}ms" le "$got" 185
  got="$(ev "return __p.rowSettled.toFixed(0)")"
  check "row scale lands within 150ms" "took ${got}ms" le "$got" 185
  got="$(ev "const l=document.querySelector('[data-press-lens]').getBoundingClientRect();return Math.round(l.width)+'x'+Math.round(l.height)")"
  check "lens is the 128px circle" "got $got" eq "$got" "128x128"
  ab screenshot "$SHOTS_DIR/live-press-lens-1280.png" >/dev/null 2>&1
  ab mouse up >/dev/null 2>&1
  sleep 0.5
  got="$(ev "return __p.shrunk.toFixed(0)")"
  check "lens shrinks in 180ms (+-30): lower" "took ${got}ms" ge "$got" 150
  check "lens shrinks in 180ms (+-30): upper" "took ${got}ms" le "$got" 215
  got="$(ev "return __sc(document.querySelector('[data-index-row]'))+'/'+document.querySelector('[data-press-lens]').hidden")"
  check "released: row back to 1, lens hidden" "got $got" eq "$got" "1/true"

  # The theme control scales once (0.97), never stacked with the row's press.
  pos="$(center "$TOGGLE")"
  ab mouse move ${pos% *} ${pos#* } >/dev/null 2>&1
  ab mouse down >/dev/null 2>&1
  sleep 0.4
  got="$(ev "return __sc(document.querySelector('$TOGGLE'))")"
  check "press on the theme control: scale 0.97, not stacked" "got $got" eq "$got" 0.97
  ab mouse up >/dev/null 2>&1

  fresh 1280 800 dark reduced-motion
  ev "$NOCLICK return 'ok'" >/dev/null
  pos="$(center '[data-index-row]')"
  ab mouse move ${pos% *} ${pos#* } >/dev/null 2>&1
  ab mouse down >/dev/null 2>&1
  sleep 0.4
  got="$(ev "const s=getComputedStyle(document.querySelector('[data-index-row]'));return (s.transform==='none'&&s.scale==='none')+'/'+document.querySelector('[data-press-lens]').hidden")"
  check "reduced motion: no scale, no lens" "got static/hidden $got" eq "$got" "true/true"
  ab mouse up >/dev/null 2>&1
fi

# ---- rise on enter (index rows) ------------------------------------------------------------------------------------
if want rise; then
  # The rise sits on the row link itself. Page-side helpers: the row list, the site curve (cubic-bezier .23,1,.32,1) and its inverse.
  HELPERS="
const rows = () => [...document.querySelectorAll('[data-index-row]')];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ty = (el) => new DOMMatrix(getComputedStyle(el).transform).m42;
const bezier = (p) => { const [x1, y1, x2, y2] = [0.23, 1, 0.32, 1]; let lo = 0, hi = 1, t = p;
  const bx = (s) => 3 * x1 * s * (1 - s) ** 2 + 3 * x2 * s * s * (1 - s) + s ** 3;
  for (let i = 0; i < 40; i++) { t = (lo + hi) / 2; if (bx(t) < p) lo = t; else hi = t; }
  return 3 * y1 * t * (1 - t) ** 2 + 3 * y2 * t * t * (1 - t) + t ** 3; };
const unbezier = (v) => { let lo = 0, hi = 1; for (let i = 0; i < 40; i++) { const m = (lo + hi) / 2; if (bezier(m) < v) lo = m; else hi = m; } return lo; };
const ready = async () => { for (let i = 0; i < 60; i++) { if (rows().at(-1).style.opacity === '0') return true; await sleep(100); } return false; };
"
  # The index holds 4 rows: size the window to the first row so the others start entirely below the fold.
  open_short() { # open_short [media...]
    fresh 1280 800 light "$@"
    local h
    h="$(ev "return Math.floor(document.querySelectorAll('[data-index-row]')[0].getBoundingClientRect().bottom)")"
    ab set viewport 1280 "$h" >/dev/null 2>&1
    ab open "$BASE_URL/" >/dev/null 2>&1
    ab wait --load load >/dev/null 2>&1
    ab wait "[data-index-row]" >/dev/null 2>&1
  }

  open_short
  got="$(ev "$HELPERS
return await ready()")"
  check "motion runtime hid the rows below the fold" "got $got" eq "$got" true
  got="$(ev "$HELPERS
const vh = innerHeight;
return rows().map((a) => [a.getBoundingClientRect().top < vh, a.style.opacity === '0']).every(([seen, hidden]) => seen !== hidden)")"
  check "rows in view at first paint have no from state, rows entirely below have one" "got $got" eq "$got" true
  got="$(ev "$HELPERS
const out = []; for (let i = 0; i < 30; i++) { out.push(rows().filter((a) => a.getBoundingClientRect().top < innerHeight).some((a) => a.style.opacity !== '' || a.style.transform !== '')); await new Promise(requestAnimationFrame); }
return out.some(Boolean)")"
  check "rows in view stay untouched for 30 frames" "got $got" eq "$got" false
  got="$(ev "const html = await (await fetch(location.href)).text(); return /data-index-row[^>]*opacity:\s*0/.test(html)")"
  check "server HTML is the end state (no opacity 0 in the markup)" "got $got" eq "$got" false

  # Scroll the hidden rows in (rows 1-3 sit 244..355px down, a 150px scroll reaches all three) and sample every frame for 1.4s. Under a dev-mode stall fewer than 2 rows can have an in-flight
  # frame; the page is reopened and sampled again, up to 3 times.
  for attempt in 1 2 3; do
    [ "$attempt" -gt 1 ] && { open_short; ev "$HELPERS
return await ready()" >/dev/null; }
    got="$(ev "$HELPERS
const hidden = rows().filter((a) => a.style.opacity === '0');
const log = hidden.map(() => []);
let stop = false; const t0 = performance.now();
const loop = () => { const t = performance.now() - t0; hidden.forEach((a, i) => log[i].push([t, +getComputedStyle(a).opacity, ty(a)])); if (!stop) requestAnimationFrame(loop); };
requestAnimationFrame(loop);
scrollTo(0, 150); // brings every hidden row in at the bottom edge without scrolling any past
await sleep(1400); stop = true;
// A row's start is recovered from its samples: t - 200 * (time fraction the site curve needs to reach the sampled opacity).
const res = log.map((l, i) => { const mid = l.filter((s) => s[1] > 0.05 && s[1] < 0.95);
  const start = mid.reduce((n, s) => n + s[0] - 200 * unbezier(s[1]), 0) / mid.length;
  const end = (l.find((s) => s[1] >= 0.999 && s[2] === 0) || [NaN])[0];
  const fit = mid.map((s) => s[0] - 200 * unbezier(s[1]));
  return { i, start, end, spread: Math.max(...fit) - Math.min(...fit), samples: mid.length, dev: Math.max(...mid.map((s) => Math.abs(s[2] - 10 * (1 - s[1])))) }; });
window.__res = res.filter((r) => r.samples >= 2);
return JSON.stringify(res.map((r) => ({ start: Math.round(r.start), end: Math.round(r.end), samples: r.samples, spread: Math.round(r.spread), dev: +r.dev.toFixed(1) })))")"
    echo "sampled rows: $got"
    [ "$(ev "return window.__res.filter((r) => r.samples >= 3).length")" -ge 2 ] 2>/dev/null && break
  done
  res_ok() { local o; o="$(ev "const r = window.__res; return r.length >= 2 && $1")"; [ "$o" = true ]; }
  check "every row finishes 200ms after its start (+-80ms)" "$got" res_ok "r.every((x) => x.end - x.start >= 140 && x.end - x.start <= 280)"
  check "translateY travels 10px to 0 with opacity (<= 2px off the curve in every sample)" "$got" res_ok "r.every((x) => x.dev < 2)"
  check "rows start 40ms apart in DOM order (25..60ms)" "$got" res_ok "r.slice(1).every((x, k) => { const d = (x.start - r[k].start) / (x.i - r[k].i); return d >= 25 && d <= 60; })"
  check "opacity follows the site curve: one start time fits every in-flight sample (spread < 40ms)" "$got" res_ok "r.filter((x) => x.samples >= 3).every((x) => x.spread < 40)"
  got="$(ev "$HELPERS
return rows().every((a) => getComputedStyle(a).opacity === '1' && !a.getAttribute('style'))")"
  check "after the rise every row is at opacity 1 and keeps no inline styles (clearProps)" "got $got" eq "$got" true
  got="$(ev "$HELPERS
scrollTo(0, 0); await sleep(500); scrollTo(0, 150); await sleep(100);
return rows().every((a) => getComputedStyle(a).opacity === '1')")"
  check "once: rows that rose do not hide or rise again" "got $got" eq "$got" true
  ab screenshot "$SHOTS_DIR/live-rise-1280-after.png" >/dev/null 2>&1

  # Tab onto a hidden row: it must read opacity 1 in the focus event itself.
  open_short
  ev "$HELPERS
return await ready()" >/dev/null
  got="$(ev "$HELPERS
window.__f = null;
document.addEventListener('focusin', (e) => { const a = e.target.closest('[data-index-row]'); if (a) window.__f = [a.dataset.indexRow, getComputedStyle(a).opacity, ty(a)].join('|'); });
const hidden = rows().find((a) => a.style.opacity === '0'); hidden.focus({ preventScroll: true });
return window.__f + '|' + hidden.dataset.indexRow")"
  check "focus on a hidden row shows it in the focus frame" "got $got" eq "$(echo "$got" | awk -F'|' '{print ($1 != "" && $1 == $4) ? $2"|"$3 : "wrong-row"}')" "1|0"

  # Reduced motion: no from state on any row.
  open_short reduced-motion
  got="$(ev "$HELPERS
await sleep(2500); scrollTo(0, 150); await sleep(300);
return rows().every((a) => a.getAttribute('style') === null || a.getAttribute('style') === '') + '|' + rows().every((a) => getComputedStyle(a).opacity === '1')")"
  check "reduced motion: no from state on any row, all at opacity 1" "got $got" eq "$got" "true|true"
fi

[ "$failed" = 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit "$failed"
