#!/usr/bin/env bash
# E02 sticky "In this post" (#48): AC-1 a click on item 5 lands heading 5 at --anchor-offset (+-2px), updates the hash and
# animates through Lenis; AC-2 at 1440 the list stays in view and marks the section the reader is in; AC-3 at 1279 there is
# no list (at 1280 there is: #190 D1); AC-4 reduced motion: the mark still updates and the jump is instant; AC-5 no transformed
# ancestor, list top constant over a wheel scroll of 3000px with Lenis on. Plus the pre-push classes: 44px rows, focus ring
# in both themes (also a hard load with the stored light theme), a hash load, Back and Forward, resize, a height change
# after load (an Inspect block opens above the headings) and zero console errors.
# The mark is checked against an oracle read from the page: the current item is the last heading whose top is at or above
# 25% of the window height (the last heading when the page is scrolled to its end), or none above the first heading.
# Needs a PRODUCTION server on the fixtures (Back goes through the router cache there):
#   CONTENT_DIR=tests/fixtures/content npm run build && CONTENT_DIR=tests/fixtures/content npx next start -p 3104
# Env: BASE_URL (default http://localhost:3104), SHOTS_DIR (default results/e02/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3104}"
SHOTS_DIR="${SHOTS_DIR:-results/e02/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e02-toc-$$)"
ARTICLE=/writing/uj1-fixture
# The rail list only: the dock holds a second nav with the same label (data-dock-list) that stays in the DOM, hidden, at 1280.
NAV='nav[aria-label="In this post"]:not([data-dock-list])'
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

# Page-side helpers, prepended to every script that needs them: the links, the index of the marked one, and the oracle.
read -r -d '' LIB <<JS
const links = [...document.querySelectorAll('$NAV a')];
const heads = links.map((a) => document.getElementById(a.dataset.id));
const marked = () => links.findIndex((a) => a.hasAttribute('aria-current'));
const expected = () => {
  let e = -1;
  heads.forEach((h, i) => { if (h.getBoundingClientRect().top <= innerHeight * 0.25 + 0.5) e = i; });
  if (scrollY >= document.documentElement.scrollHeight - innerHeight - 1) e = heads.length - 1;
  return e;
};
const settled = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
JS
pg() { { printf '%s\n' "$LIB"; cat; } | ev; } # a script with the helpers, on stdin
# A wait condition on the page: the helpers plus an expression
wait_js() { ab wait --fn "(()=>{ $(printf '%s' "$LIB" | tr '\n' ' ') return ($1) })()" >/dev/null 2>&1; }
mark_ok() { wait_js 'marked() === expected()'; }
now() { printf '%s' 'return JSON.stringify({m: marked(), e: expected(), y: Math.round(scrollY)})' | pg; }

fresh() { # fresh <path> <width> <height> [media...]: a new page load, waiting until the list has hydrated its runtime
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" "$3" >/dev/null 2>&1
  local path="$1"
  shift 3
  ab set media "${@:-light}" >/dev/null 2>&1
  ab console --clear >/dev/null 2>&1
  ab errors --clear >/dev/null 2>&1
  ab open "$BASE_URL$path" >/dev/null 2>&1 || ab open "$BASE_URL$path" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait --fn "document.querySelectorAll('$NAV a').length > 0" >/dev/null 2>&1
}
# The motion runtime is up when a scroll to the first heading marks it. Wait for that, so a check never races the runtime.
runtime_up() { # scroll to the first heading, wait for its mark, return to the top
  ab eval "document.getElementById(document.querySelector('$NAV a').dataset.id).scrollIntoView()" >/dev/null 2>&1
  ab wait --fn "document.querySelector('$NAV a[aria-current]') !== null" >/dev/null 2>&1
  ab eval "window.scrollTo(0, 0)" >/dev/null 2>&1
  ab wait --fn "document.querySelector('$NAV a[aria-current]') === null" >/dev/null 2>&1
}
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

# --- AC-3: 1279 has no list, 1280 has a sticky one (#190 D1) -----------------------------------------------------------------------
fresh "$ARTICLE" 1279 900
check "AC-3 at 1279 the list has no box (its slot is display none: no links to tab to)" "" eq "$(ev "const n=document.querySelector('$NAV');return n.getClientRects().length+'|'+(n.offsetParent===null)")" "0|true"
fresh "$ARTICLE" 375 812
check "at 375 the list has no box either" "" eq "$(ev "return document.querySelector('$NAV').getClientRects().length")" 0
fresh "$ARTICLE" 1280 900
check "AC-3 at 1280 the list is there, 200px wide, position sticky" "" eq "$(ev "const n=document.querySelector('$NAV');const r=n.getBoundingClientRect();return Math.round(r.width)+'|'+getComputedStyle(n).position")" "200|sticky"
check "the list holds one link per h2/h3 in the article (6) and the title" "" eq "$(ev "return document.querySelectorAll('$NAV a').length+'|'+document.querySelector('$NAV p').textContent")" "6|In this post"
check "AC-3 at 1280 the list fits in the aside: right edge <= the window, no horizontal scroll" "" eq "$(ev "const r=document.querySelector('$NAV').getBoundingClientRect();return (r.right<=innerWidth)+'|'+(document.documentElement.scrollWidth<=innerWidth)")" "true|true"
check "sourcetms 10.3 label 14/21 500, links 14/21 in gray-11" "" eq "$(ev "const n=document.querySelector('$NAV');const l=getComputedStyle(n.querySelector('p'));const a=getComputedStyle(n.querySelector('a:not([aria-current])'));const t=document.createElement('i');t.style.color='var(--color-text-secondary)';n.append(t);const g11=getComputedStyle(t).color;t.remove();return l.fontSize+'/'+l.lineHeight+'/'+l.fontWeight+'|'+a.fontSize+'/'+a.lineHeight+'|'+(a.color===g11)")" "14px/21px/500|14px/21px|true"
check "no heading is marked above the first one" "" eq "$(ev "return document.querySelectorAll('$NAV a[aria-current]').length")" 0

# --- INV-6: rows are 44px and every sampled point hits the link, at 1280 and 1440 ----------------------------------------
read -r -d '' HIT <<JS
const out = [...document.querySelectorAll('$NAV a')].map((a) => {
  const r = a.getBoundingClientRect();
  const pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 8, r.top + 8], [r.right - 8, r.top + 8], [r.left + 8, r.bottom - 8], [r.right - 8, r.bottom - 8]];
  const hits = pts.filter(([x, y]) => { const e = document.elementFromPoint(x, y); return e === a || a.contains(e); }).length;
  return Math.round(r.width) + 'x' + Math.round(r.height) + ':' + hits;
});
return out.join(',') + '|hscroll=' + (document.documentElement.scrollWidth > innerWidth);
JS
for w in 1280 1440; do
  fresh "$ARTICLE" "$w" 900
  got="$(printf '%s' "$HIT" | ev)"
  check "INV-6 at $w every row is at least 44x44 and all 5 sampled points hit it ($got)" "" eq "$(echo "$got" | tr ',|' '\n\n' | grep -c '^200x44:5$')" 6
  check "no horizontal scroll at $w" "$got" eq "${got##*|}" "hscroll=false"
done

# --- AC-2 and AC-5: 1440, scroll past section 3 --------------------------------------------------------------------------
fresh "$ARTICLE" 1440 900
runtime_up
check "AC-5 the motion runtime has Lenis on (html.lenis)" "" eq "$(ev "return document.documentElement.classList.contains('lenis')")" true
check "AC-5 no ancestor of the list has a transform, filter or contain (sticky survives)" "" eq "$(ev "let n=document.querySelector('$NAV').parentElement;const bad=[];while(n&&n!==document.documentElement){const c=getComputedStyle(n);if(c.transform!=='none'||c.filter!=='none'||c.perspective!=='none'||c.contain!=='none'||/(auto|scroll|hidden|clip)/.test(c.overflow))bad.push(n.tagName);n=n.parentElement}return bad.join(',')||'none'")" none
ab eval "window.scrollTo(0, document.getElementById('quality-gates').getBoundingClientRect().top + scrollY + 300)" >/dev/null 2>&1
ab wait --fn "document.querySelector('$NAV a[aria-current]')?.dataset.id === 'quality-gates'" >/dev/null 2>&1
check "AC-2 scrolled past section 3: item 3 (Quality gates) is current, and only it" "$(now)" eq "$(ev "return [...document.querySelectorAll('$NAV a[aria-current]')].map((a)=>a.textContent).join(',')")" "Quality gates"
check "AC-2 the list is still in view (top 48, whole list inside the window)" "" eq "$(ev "const r=document.querySelector('$NAV').getBoundingClientRect();return r.top===48&&r.bottom<=innerHeight")" true
check "AC-2 the mark is aria-current=location, in the viewed text colour" "" eq "$(ev "const a=document.querySelector('$NAV a[aria-current]');return a.getAttribute('aria-current')+'|'+(getComputedStyle(a).color===getComputedStyle(document.body).color)")" "location|true"
# a wheel scroll of 3000px through Lenis: the list's top never moves
ab eval "window.scrollTo(0, 0)" >/dev/null 2>&1
ab wait --fn "scrollY === 0" >/dev/null 2>&1
ab mouse move 700 450 >/dev/null 2>&1
# The list starts at the top of the column (the shell's 112px padding) and sticks at 48 once the page has scrolled the
# difference; from then on its top never moves. Frames before that point are not recorded.
ab eval "window.__start = Math.round(document.querySelector('$NAV').getBoundingClientRect().top); window.__tops = []; (function f(){ if (scrollY >= window.__start - 48) window.__tops.push(Math.round(document.querySelector('$NAV').getBoundingClientRect().top)); if (window.__tops.length < 4000) requestAnimationFrame(f) })()" >/dev/null 2>&1
for _ in 1 2 3 4 5 6; do ab mouse wheel 500 >/dev/null 2>&1; done
ab wait --fn "scrollY > 2900" >/dev/null 2>&1
check "AC-5 a wheel scroll of 3000px: scrollY is $(ev 'return Math.round(scrollY)'), the list starts at $(ev 'return window.__start') and its top is 48 in every frame once stuck" "" eq "$(ev "const t=[...new Set(window.__tops)];return t.join(',')")" 48
ab eval "window.__tops.length = 4000" >/dev/null 2>&1
check "after the wheel scroll the mark matches the page (end of page: last item)" "$(now)" mark_ok
check "console clean through the scroll" "" eq "$(console_errors)" 0

# --- AC-1: click item 5 ----------------------------------------------------------------------------------------------------
fresh "$ARTICLE" 1440 900
runtime_up
ab eval "window.__s = []; (function f(){ window.__s.push(Math.round(scrollY)); if (window.__s.length < 150) requestAnimationFrame(f) })()" >/dev/null 2>&1
h0="$(ev 'return history.length')"
ab click "$NAV a:nth-of-type(5)" >/dev/null 2>&1
ab wait --fn "location.hash === '#what-broke'" >/dev/null 2>&1
ab wait --fn "Math.abs(document.getElementById('what-broke').getBoundingClientRect().top - parseFloat(getComputedStyle(document.getElementById('what-broke')).scrollMarginTop)) <= 2 && window.__s.length >= 150" >/dev/null 2>&1
got="$(ev "await new Promise((r)=>requestAnimationFrame(()=>requestAnimationFrame(r)));const h=document.getElementById('what-broke');return Math.round(h.getBoundingClientRect().top)+'|'+getComputedStyle(h).scrollMarginTop+'|'+location.hash+'|'+(history.length-$h0)")"
check "AC-1 item 5 is the 5th heading (What broke) and it lands at --anchor-offset +-2px, hash updated, one history entry ($got)" "" eq "$got" "24|24px|#what-broke|1"
seen="$(ev 'return [...new Set(window.__s)].length')"
check "AC-1 the jump ran through Lenis (animated: $seen distinct scroll positions on the way, at least 3)" "" ge "$seen" 3
check "AC-1 the clicked item is the current one" "$(now)" eq "$(ev "return document.querySelector('$NAV a[aria-current]')?.textContent")" "What broke"
ab screenshot "$SHOTS_DIR/i48-toc-1440.png" >/dev/null 2>&1

# --- hash load, Back and Forward ---------------------------------------------------------------------------------------------
fresh "$ARTICLE#quality-gates" 1440 900
ab wait --fn "document.querySelector('$NAV a[aria-current]')?.dataset.id === 'quality-gates'" >/dev/null 2>&1
check "a hard load on #quality-gates marks Quality gates" "$(now)" eq "$(ev "return document.querySelector('$NAV a[aria-current]')?.textContent")" "Quality gates"
fresh "$ARTICLE" 1440 900
runtime_up
ab eval "window.scrollTo(0, 1300)" >/dev/null 2>&1
mark_ok
y0="$(ev 'return Math.round(scrollY)')"
ab click "$NAV a:nth-of-type(5)" >/dev/null 2>&1
ab wait --fn "location.hash === '#what-broke' && Math.abs(document.getElementById('what-broke').getBoundingClientRect().top - 24) <= 2" >/dev/null 2>&1
ab back >/dev/null 2>&1
ab wait --fn "location.hash === ''" >/dev/null 2>&1
check "Back: the hash is gone and the scroll is back where it was (y=$y0)" "$(now)" wait_js "Math.abs(scrollY - $y0) < 30"
check "Back: the mark matches the page" "$(now)" mark_ok
ab forward >/dev/null 2>&1
ab wait --fn "location.hash === '#what-broke'" >/dev/null 2>&1
ab wait --fn "Math.abs(document.getElementById('what-broke').getBoundingClientRect().top - 24) <= 3" >/dev/null 2>&1
mark_ok
check "Forward: heading 5 is current again" "$(now)" eq "$(ev "return document.querySelector('$NAV a[aria-current]')?.textContent")" "What broke"

# --- resize and height change ----------------------------------------------------------------------------------------------------
fresh "$ARTICLE" 1440 900
runtime_up
ab eval "window.scrollTo(0, document.getElementById('what-a-gate-checks').getBoundingClientRect().top + scrollY - 100)" >/dev/null 2>&1
mark_ok
ab set viewport 1440 500 >/dev/null 2>&1
check "a shorter window (1440x500): the mark follows the new 25% line" "$(now)" mark_ok
ab set viewport 1440 1200 >/dev/null 2>&1
check "a taller window (1440x1200): the mark follows the new 25% line" "$(now)" mark_ok
ab set viewport 1100 900 >/dev/null 2>&1
check "at 1100 the list is gone" "" eq "$(ev "return document.querySelector('$NAV').getClientRects().length")" 0
ab set viewport 1440 900 >/dev/null 2>&1
ab wait --fn "document.querySelector('$NAV').getClientRects().length === 1" >/dev/null 2>&1
check "back at 1440 the list is back and the mark matches" "$(now)" mark_ok
# an Inspect block above "What a gate checks" opens: every later heading moves down; the mark must follow with no scroll
ab eval "document.getElementById('what-a-gate-checks').scrollIntoView(); window.scrollBy(0, -40)" >/dev/null 2>&1
mark_ok
ab eval "document.querySelector('details[data-inspect] > summary').scrollIntoView({block:'center'})" >/dev/null 2>&1
ab eval "window.__before = document.querySelector('$NAV a[aria-current]')?.textContent" >/dev/null 2>&1
ab eval "const d=document.createElement('div');d.style.height='1400px';d.setAttribute('data-e2e-spacer','');document.querySelector('details[data-inspect]').after(d)" >/dev/null 2>&1
check "a height change after load (1400px inserted above the headings): the mark follows without a scroll" "$(now)" mark_ok
ab eval "document.querySelector('[data-e2e-spacer]').remove()" >/dev/null 2>&1
check "the height going back: the mark follows again" "$(now)" mark_ok

# --- AC-4: reduced motion ------------------------------------------------------------------------------------------------------
fresh "$ARTICLE" 1440 900 light reduced-motion
runtime_up
check "AC-4 reduced motion: no Lenis" "" eq "$(ev "return document.documentElement.classList.contains('lenis')")" false
ab eval "window.scrollTo(0, document.getElementById('quality-gates').getBoundingClientRect().top + scrollY + 300)" >/dev/null 2>&1
ab wait --fn "document.querySelector('$NAV a[aria-current]')?.dataset.id === 'quality-gates'" >/dev/null 2>&1
check "AC-4 reduced motion: the mark still updates (Quality gates)" "$(now)" eq "$(ev "return document.querySelector('$NAV a[aria-current]')?.textContent")" "Quality gates"
check "AC-4 reduced motion: the colour change takes 0s" "" eq "$(ev "return getComputedStyle(document.querySelector('$NAV a')).transitionDuration")" "0s"
ab eval "window.scrollTo(0, 0)" >/dev/null 2>&1
ab wait --fn "scrollY === 0" >/dev/null 2>&1
ab eval "window.__s = []; (function f(){ window.__s.push(Math.round(scrollY)); if (window.__s.length < 90) requestAnimationFrame(f) })()" >/dev/null 2>&1
ab click "$NAV a:nth-of-type(5)" >/dev/null 2>&1
ab wait --fn "location.hash === '#what-broke' && window.__s.length >= 90" >/dev/null 2>&1
got="$(ev "const h=document.getElementById('what-broke');return Math.round(h.getBoundingClientRect().top)+'|'+[...new Set(window.__s)].length")"
check "AC-4 reduced motion: the anchor jump is instant (24px, scroll positions seen: 0 then the target, $got)" "" eq "$got" "24|2"
ab wait --fn "document.querySelector('$NAV a[aria-current]')?.dataset.id === 'what-broke'" >/dev/null 2>&1
check "AC-4 reduced motion: the clicked item is current" "$(now)" eq "$(ev "return document.querySelector('$NAV a[aria-current]')?.textContent")" "What broke"

# --- focus ring, both themes, hard load with the stored light theme -----------------------------------------------------------------
read -r -d '' RING <<'JS'
const s = document.activeElement;
const cs = getComputedStyle(s);
const lum = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map(Number).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
return (s.matches('nav[aria-label="In this post"] a') ? 'link ' : 'other ') + cs.outlineStyle + ' ' + cs.outlineWidth + ' ratio=' + ratio(cs.outlineColor, getComputedStyle(document.body).backgroundColor).toFixed(1);
JS
tab_to_link() { # keyboard-focus the first list link the way a reader does
  for _ in $(seq 1 40); do
    ab press Tab >/dev/null 2>&1
    [ "$(ev "return document.activeElement&&document.activeElement.matches('$NAV a')")" = true ] && return 0
  done
  return 1
}
ring() { # ring <label> <os media> <stored theme or none>
  fresh "$ARTICLE" 1440 900 "$2"
  if [ "$3" != none ]; then ev "localStorage.setItem('theme','$3');return 'ok'" >/dev/null; ab reload >/dev/null 2>&1; ab wait --load load >/dev/null 2>&1; ab wait --fn "document.querySelectorAll('$NAV a').length > 0" >/dev/null 2>&1; fi
  tab_to_link
  got="$(printf '%s' "$RING" | ev)"
  r="${got##*ratio=}"
  check "focus ring on a list link, $1: 2px solid ($got)" "" eq "$(echo "$got" | grep -c '^link solid 2px')" 1
  check "focus ring contrast >= 3, $1" "$got" ge "$r" 3
}
ring "light OS, nothing stored" light none
ring "dark OS, nothing stored" dark none
ring "dark OS, hard load with stored light" dark light
ring "light OS, hard load with stored dark" light dark
ev "localStorage.removeItem('theme');return 'ok'" >/dev/null
# keyboard activation (Enter) goes native: same landing, hash updated
fresh "$ARTICLE" 1440 900
runtime_up
tab_to_link
ab press Enter >/dev/null 2>&1
ab wait --fn "location.hash === '#getting-trades-in'" >/dev/null 2>&1
ab wait --fn "Math.abs(document.getElementById('getting-trades-in').getBoundingClientRect().top - 24) <= 2" >/dev/null 2>&1
check "keyboard: Enter on item 1 lands heading 1 at --anchor-offset" "$(now)" eq "$(ev "return Math.round(document.getElementById('getting-trades-in').getBoundingClientRect().top)")" 24

# --- #182: a list taller than a short window scrolls inside itself, and returns to the top when no row is marked ----------------------
fresh "$ARTICLE" 1280 300
runtime_up
ab eval "window.scrollTo(0, document.documentElement.scrollHeight)" >/dev/null 2>&1
mark_ok
ab wait --fn "document.querySelector('$NAV').scrollTop > 0" >/dev/null 2>&1
inner="$(ev "const n=document.querySelector('$NAV');return (n.scrollHeight>n.clientHeight)+'|'+(n.scrollTop>0)")"
check "#182 at 1280x300 the list overflows and scrolls inside itself with the last row marked" "got $inner" eq "$inner" "true|true"
ab eval "window.scrollTo(0, 0)" >/dev/null 2>&1
ab wait --fn "document.querySelector('$NAV a[aria-current]') === null" >/dev/null 2>&1
ab wait --fn "document.querySelector('$NAV').scrollTop === 0" >/dev/null 2>&1
check "#182 back at the top with no row marked the list's scrollTop is 0" "scrollTop $(ev "return document.querySelector('$NAV').scrollTop")" eq "$(ev "return document.querySelector('$NAV').scrollTop")" 0

# --- light and dark shots ------------------------------------------------------------------------------------------------------------
fresh "$ARTICLE" 1440 900 dark
runtime_up
ab eval "window.scrollTo(0, document.getElementById('quality-gates').getBoundingClientRect().top + scrollY + 300)" >/dev/null 2>&1
mark_ok
ab screenshot "$SHOTS_DIR/i48-toc-1440-dark.png" >/dev/null 2>&1
check "zero console errors across the run" "" eq "$(console_errors)" 0

if [ "$failed" = 0 ]; then echo "ALL PASS"; else echo "SOME FAILED"; exit 1; fi
