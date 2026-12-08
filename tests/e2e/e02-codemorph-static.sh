#!/usr/bin/env bash
# E02 code morph, static (#51): AC-1 pill tabs per step and none on a lone fence, AC-2 keyboard and focus ring,
# AC-3 copy puts the selected step on the clipboard, AC-4 reduced motion runs no animation, AC-90 a sideways wheel
# scrolls the block (not the page) with Lenis on, plus Fitts (44px), Doherty (< 400ms) and INV-9 (no page scroll at 320).
# Needs a PRODUCTION server on the fixtures:
#   CONTENT_DIR=tests/fixtures/content npm run build && CONTENT_DIR=tests/fixtures/content npx next start -p 3101
# Env: BASE_URL (default http://localhost:3104), SHOTS_DIR (default results/e02/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3104}"
SHOTS_DIR="${SHOTS_DIR:-results/e02/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e02-codemorph-$$)"
ARTICLE=/writing/uj1-fixture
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
ge() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a>=b)}'; }
gt() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a>b)}'; }
lt() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a<b)}'; }
until_true() { ev "for (let i = 0; i < 100; i++) { if ($1) return 'true'; await new Promise((r) => setTimeout(r, 50)); } return 'false'"; } # <= 5s
trap 'ab close >/dev/null 2>&1 || true' EXIT

# Blocks in document order: [0] the 3-step group, [1] the lone fence.
B='document.querySelectorAll("[data-code-morph]")'
ISLAND="$B.length === 2 && $B[0].querySelectorAll('[role=tab]').length > 0 && $B[1].querySelector('button[aria-label]') !== null"

fresh() { # fresh <path> <width> <height> <media...>: a new page load at that size, waiting for the island
  local path="$1" w="$2" h="$3"
  shift 3
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$w" "$h" >/dev/null 2>&1
  ab set media "$@" >/dev/null 2>&1
  ab console --clear >/dev/null 2>&1
  ab errors --clear >/dev/null 2>&1
  ab open "$BASE_URL$path" >/dev/null 2>&1 || ab open "$BASE_URL$path" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  until_true "$ISLAND" >/dev/null
}
console_errors() {
  local c e
  c="$(ab console 2>/dev/null | grep -c '^\[error\]')"
  e="$(ab errors --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{process.stdout.write(String(JSON.parse(s).data.errors.length))}catch(e){process.stdout.write('0')}})")"
  echo $((c + e))
}
# selected tab | visible panels | focused tab, for block 0
STATE="const b = $B[0]; const tabs = [...b.querySelectorAll('[role=tab]')];
return tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true') + '|' + [...b.querySelectorAll('[data-step]')].map((p, i) => (getComputedStyle(p).visibility === 'visible' ? i : '')).join('') + '|' + tabs.indexOf(document.activeElement);"
key() { ab press "$1" >/dev/null 2>&1; until_true "document.activeElement?.getAttribute('aria-selected') === 'true'" >/dev/null; ev "$STATE"; }

# --- preflight: a production build on the fixtures ------------------------------------------------------------------
headers="$(curl -s -D - -o /dev/null "$BASE_URL$ARTICLE" 2>/dev/null | tr -d '\r')"
if ! grep -qi '^HTTP/.* 200' <<<"$headers"; then echo "FAIL preflight: $BASE_URL$ARTICLE is not 200. Build and start on CONTENT_DIR=tests/fixtures/content (header of this file)."; exit 1; fi
if ! grep -qi '^cache-control:.*s-maxage' <<<"$headers"; then echo "FAIL preflight: not a production build (dev server). Run next build, then next start."; exit 1; fi
echo "PASS preflight: production build on $BASE_URL"

# --- AC-1: one pill tab per step, no tab bar for a lone fence; Fitts: 44px ------------------------------------------
for w in 1280 375; do
  fresh "$ARTICLE" "$w" 812 light
  check "AC-1 island loaded at $w" "" eq "$(until_true "$ISLAND")" true
  got="$(ev "const b = $B; return b[0].querySelectorAll('[role=tablist] [role=tab]').length + '|' + b[0].querySelectorAll('[data-step]').length + '|' + b[1].querySelectorAll('[role=tablist]').length + '|' + b[1].querySelectorAll('[data-step]').length")"
  check "AC-1 group: 3 tabs, 3 panels; lone fence: no tab bar, 1 panel at $w (tabs|panels|lone tablists|lone panels)" "got $got" eq "$got" "3|3|0|1"
  got="$(ev "const els = [...$B].flatMap((b) => [...b.querySelectorAll('[role=tab], button[aria-label]')]); return els.length + '|' + Math.round(Math.min(...els.map((e) => Math.min(e.getBoundingClientRect().width, e.getBoundingClientRect().height))))")"
  check "Fitts: 3 tabs + 2 copy buttons, smallest side >= 44px at $w (count|min)" "got $got" eq "${got%%|*}|$(ge "${got##*|}" 44 && echo ok)" "5|ok"
  check "INV-9 no horizontal page scroll at $w" "" eq "$(ev "return document.documentElement.scrollWidth <= innerWidth")" true
  if [ "$w" = 1280 ]; then ev "$B[0].scrollIntoView({ block: 'center' }); return 1" >/dev/null; ab screenshot "$SHOTS_DIR/i51-codemorph-1280.png" >/dev/null 2>&1; fi
  got="$(ev "const b = $B; return [...b].map((x) => [...x.querySelectorAll('[data-step]')].map((p) => p.textContent.split('\n').length + '=' + p.querySelectorAll('[data-line]').length).join(',')).join(';')")"
  check "D5: panel textContent lines = fence lines = data-line count at $w" "got $got" eq "$got" "5=5,7=7,9=9;2=2"
done

# --- #198: a one-letter step title still gives a 44px-wide tab; #200: at 375 and 320 the tabs stay one row and scroll --
fresh "$ARTICLE" 1280 800 light
got="$(ev "const t = $B[0].querySelector('[role=tab]'); t.firstElementChild.textContent = 'A'; return Math.round(t.getBoundingClientRect().width)")"
check "#198 a one-letter step title: the tab is still >= 44px wide (${got}px)" "" ge "${got:-0}" 44
check "#227 at 1280 the tabs all fit and no fade is drawn" "" eq "$(ev "const l = $B[0].querySelector('[role=tablist]'); return l.scrollWidth <= l.clientWidth && getComputedStyle(l).maskImage === 'none'")" true
for w in 375 320; do
  fresh "$ARTICLE" "$w" 812 light
  got="$(ev "const l = $B[0].querySelector('[role=tablist]'); const r = [...l.querySelectorAll('[role=tab]')].map((t) => t.getBoundingClientRect()); return new Set(r.map((x) => Math.round(x.top))).size + '|' + (l.scrollWidth > l.clientWidth) + '|' + Math.round(Math.min(...r.map((x) => Math.min(x.width, x.height)))) + '|' + Math.round(l.getBoundingClientRect().height)")"
  IFS='|' read -r rows over min bar <<<"$got"
  check "#200 at $w: the 3 tabs share one row (rows $rows)" "got $got" eq "$rows" 1
  check "#200 at $w: the tab row scrolls sideways (overflows $over)" "got $got" eq "$over" true
  check "#200 at $w: every tab is >= 44px both ways, the bar is under 60px tall (min $min, bar ${bar}px)" "got $got" eq "$(ge "${min:-0}" 44 && lt "${bar:-999}" 60 && echo ok)" ok
  # #227: while the row can still scroll right a fade at its right edge says so; at the end it is gone
  LIST="$B[0].querySelector('[role=tablist]')"
  CUE="const l = $LIST, m = getComputedStyle(l).maskImage; return m.includes('gradient') + '|' + (l.scrollLeft + l.clientWidth < l.scrollWidth)"
  check "#227 at $w: a right-edge fade shows while the row can scroll right (cue|more)" "got $(ev "$CUE")" eq "$(until_true "getComputedStyle($LIST).maskImage.includes('gradient')")|$(ev "return $LIST.scrollLeft + $LIST.clientWidth < $LIST.scrollWidth")" "true|true"
  ev "$LIST.scrollLeft = $LIST.scrollWidth; return 1" >/dev/null
  check "#227 at $w: scrolled to the end the fade is gone (cue|more)" "got $(ev "$CUE")" eq "$(until_true "getComputedStyle($LIST).maskImage === 'none'")|$(ev "return $LIST.scrollLeft + $LIST.clientWidth < $LIST.scrollWidth")" "true|false"
  ev "$LIST.scrollLeft = 0; return 1" >/dev/null
  ab press Tab >/dev/null 2>&1
  ev "$B[0].querySelector('[role=tab][aria-selected=true]').focus(); return 1" >/dev/null
  key End >/dev/null
  got="$(ev "const t = document.activeElement, l = t.closest('[role=tablist]'), cs = getComputedStyle(t), g = parseFloat(cs.outlineOffset) + parseFloat(cs.outlineWidth), a = t.getBoundingClientRect(), c = l.getBoundingClientRect(); return getComputedStyle(l).overflowX === 'visible' || (a.left - g >= c.left - 0.5 && a.right + g <= c.right + 0.5 && a.top - g >= c.top - 0.5 && a.bottom + g <= c.bottom + 0.5)")"
  check "#200 at $w: the focus ring of the last tab is not clipped by the scrolling row (0.5px for text widths)" "got $got" eq "$got" true
  # #275: ArrowRight from the first tab scrolls the row until the second tab and its 4px ring clear the 24px fade
  key Home >/dev/null
  key ArrowRight >/dev/null
  CLEAR="(() => { const t = document.activeElement, r = t.closest('[role=tablist]').getBoundingClientRect(); return t.getBoundingClientRect().right + 4 <= r.right - 24 + 0.5; })()"
  check "#275 at $w: ArrowRight from tab 1: the focused tab's right edge + 4px (ring) is <= the row's right - 24px (fade)" "got $(ev "const t = document.activeElement, l = t.closest('[role=tablist]'); return Math.round(t.getBoundingClientRect().right) + '|' + Math.round(l.getBoundingClientRect().right) + '|' + l.scrollLeft")" eq "$(until_true "$CLEAR")" true
done

# --- AC-2: arrows/Home/End move and select (wrapping), Enter selects, focus ring in both themes; Doherty -------------
fresh "$ARTICLE" 1280 800 light
check "AC-2 roving tabindex: only the selected tab is in the Tab order" "" eq "$(ev "return [...$B[0].querySelectorAll('[role=tab]')].map((t) => t.tabIndex).join(',')")" "0,-1,-1"
ab press Tab >/dev/null 2>&1 # keyboard modality, then focus the selected tab the way Tab lands on it
ev "$B[0].querySelector('[role=tab][aria-selected=true]').focus(); return 1" >/dev/null
check "AC-2 start: tab 1 selected, panel 1 visible, tab 1 focused" "" eq "$(ev "$STATE")" "0|0|0"
check "AC-2 ArrowRight selects tab 2" "" eq "$(key ArrowRight)" "1|1|1"
check "AC-2 End selects tab 3" "" eq "$(key End)" "2|2|2"
check "AC-2 ArrowRight wraps to tab 1" "" eq "$(key ArrowRight)" "0|0|0"
check "AC-2 ArrowLeft wraps to tab 3" "" eq "$(key ArrowLeft)" "2|2|2"
check "AC-2 Home selects tab 1" "" eq "$(key Home)" "0|0|0"
ev "$B[0].querySelectorAll('[role=tab]')[1].focus(); return 1" >/dev/null
ab press Enter >/dev/null 2>&1
until_true "$B[0].querySelectorAll('[role=tab]')[1].getAttribute('aria-selected') === 'true'" >/dev/null
check "AC-2 Enter on tab 2 selects it" "" eq "$(ev "$STATE")" "1|1|1"
got="$(ev "const t = $B[0].querySelectorAll('[role=tab]')[2], p = $B[0].querySelectorAll('[data-step]')[2]; const s = performance.now(); t.click(); while (getComputedStyle(p).visibility !== 'visible' && performance.now() - s < 2000) await new Promise((r) => requestAnimationFrame(r)); return Math.round(performance.now() - s)")"
check "Doherty: a tab change shows its panel in < 400ms (${got}ms)" "" lt "${got:-9999}" 400

read -r -d '' RING <<'JS'
const s = document.activeElement;
const cs = getComputedStyle(s);
const lum = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map(Number).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
return (s.getAttribute('role') ?? s.tagName) + ' ' + cs.outlineStyle + ' ' + cs.outlineWidth + ' ratio=' + ratio(cs.outlineColor, getComputedStyle(s.closest('[data-code-morph]')).backgroundColor).toFixed(1);
JS
ring() { # ring <label> <os media> <stored theme or none>
  fresh "$ARTICLE" 1280 800 "$2"
  if [ "$3" != none ]; then ev "localStorage.setItem('theme','$3');return 'ok'" >/dev/null; ab reload >/dev/null 2>&1; ab wait --load load >/dev/null 2>&1; until_true "$ISLAND" >/dev/null; fi
  ab press Tab >/dev/null 2>&1
  ev "$B[0].querySelector('[role=tab][aria-selected=true]').focus(); return 1" >/dev/null
  got="$(printf '%s' "$RING" | ev)"
  check "AC-2 focus ring on the tab, $1: 2px solid ($got)" "" eq "$(echo "$got" | grep -c '^tab solid 2px')" 1
  check "AC-2 focus ring contrast >= 3 on the block, $1" "$got" ge "${got##*ratio=}" 3
}
ring "light OS, nothing stored" light none
ring "dark OS, nothing stored" dark none
ring "dark OS, hard load with stored light" dark light
ring "light OS, hard load with stored dark" light dark

# --- #263: the sideways code scroller is a named focus stop: Tab reaches it, a visible ring, ArrowRight scrolls it ----------
BOX="document.activeElement"
for w in 1280 375; do
  fresh "$ARTICLE" "$w" 812 light
  ab press Tab >/dev/null 2>&1
  ev "$B[0].querySelector('[role=tab][aria-selected=true]').focus(); return 1" >/dev/null
  ab press Tab >/dev/null 2>&1 # the copy button
  ab press Tab >/dev/null 2>&1 # the code box
  got="$(ev "const a = $BOX; const g = a.closest('[data-code-morph]'); return (a === $B[0].querySelector('[data-code-box]')) + '|' + a.getAttribute('tabindex') + '|' + a.getAttribute('role') + '|' + (a.getAttribute('aria-label') === g.getAttribute('aria-label') + ', code')")"
  check "#263 at $w: Tab from the selected tab (tab, copy, then) lands on the grouped code box, tabindex 0, role region, name '<block label>, code' (is box|tabindex|role|name)" "got $got" eq "$got" "true|0|region|true"
  ev "const c = $B[1].querySelector('button[aria-label]'); c.focus(); return 1" >/dev/null
  ab press Tab >/dev/null 2>&1
  got="$(ev "const a = $BOX; return (a === $B[1].querySelector('[data-code-box]')) + '|' + a.getAttribute('role') + '|' + (a.getAttribute('aria-label') === $B[1].getAttribute('aria-label') + ', code')")"
  check "#263 at $w: Tab from the lone fence's copy button lands on its code box, role region, name '<file>, code' (is box|role|name)" "got $got" eq "$got" "true|region|true"
done
for theme in "light none" "dark none" "dark light"; do
  set -- $theme
  fresh "$ARTICLE" 375 812 "$1"
  if [ "$2" != none ]; then ev "localStorage.setItem('theme','$2');return 'ok'" >/dev/null; ab reload >/dev/null 2>&1; ab wait --load load >/dev/null 2>&1; until_true "$ISLAND" >/dev/null; fi
  ab press Tab >/dev/null 2>&1
  ev "$B[0].querySelector('[role=tab][aria-selected=true]').focus(); return 1" >/dev/null
  ab press Tab >/dev/null 2>&1
  ab press Tab >/dev/null 2>&1
  got="$(printf '%s' "$RING" | ev)"
  check "#263 focus ring on the code box, OS $1, stored $2: 2px solid ($got)" "" eq "$(echo "$got" | grep -c '^region solid 2px')" 1
  check "#263 focus ring contrast >= 3 on the block, OS $1, stored $2" "$got" ge "${got##*ratio=}" 3
  # the ring is drawn outside the box (offset + width) and an ancestor that clips (overflow not visible) can cut it off
  got="$(ev "const a = $BOX, cs = getComputedStyle(a), r = a.getBoundingClientRect(), g = parseFloat(cs.outlineOffset) + parseFloat(cs.outlineWidth); for (let p = a.parentElement; p; p = p.parentElement) { const o = getComputedStyle(p); if (o.overflowX === 'visible' && o.overflowY === 'visible') continue; const c = p.getBoundingClientRect(); if (r.left - g < c.left - 0.5 || r.right + g > c.right + 0.5 || r.top - g < c.top - 0.5 || r.bottom + g > c.bottom + 0.5) return 'clipped by ' + p.tagName + '.' + p.className.slice(0, 30); } return 'visible'")"
  check "#263 the ring on the code box is not clipped by any ancestor, OS $1, stored $2" "got $got" eq "$got" visible
done
fresh "$ARTICLE" 375 812 light
ab press Tab >/dev/null 2>&1
ev "$B[0].querySelector('[role=tab][aria-selected=true]').focus(); return 1" >/dev/null
ab press Tab >/dev/null 2>&1
ab press Tab >/dev/null 2>&1
ev "$BOX.scrollLeft = 0; return 1" >/dev/null
ab press ArrowRight >/dev/null 2>&1
check "#263 at 375: ArrowRight on the focused code box scrolls it sideways (scrollLeft > 0)" "got $(ev "return Math.round($BOX.scrollLeft)")" eq "$(until_true "document.activeElement.hasAttribute('data-code-box') && document.activeElement.scrollLeft > 0")" true
ab screenshot "$SHOTS_DIR/i263-codemorph-box-focus-375.png" >/dev/null 2>&1

# --- AC-3: copy puts the selected step's code on the clipboard (step 1, then step 2) ------------------------------------
# agent-browser cannot read the clipboard (clipboard-read stays denied after a CDP Browser.grantPermissions), so the
# script stubs navigator.clipboard.writeText before a real click and compares what the button wrote (plan #51 [ACK]).
fresh "$ARTICLE" 1280 800 light
stub() { ev "window.__copied = null; navigator.clipboard.writeText = (t) => { window.__copied = t; return $1; }; return 1" >/dev/null; }
click_copy() { # a real click on block 0's copy button: the clipboard write needs a user gesture
  local xy
  xy="$(ev "const c = $B[0].querySelector('[role=status]').previousElementSibling; c.scrollIntoView({ block: 'center' }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); const r = c.getBoundingClientRect(); return Math.round(r.x + r.width / 2) + ' ' + Math.round(r.y + r.height / 2)")"
  ab mouse move ${xy% *} ${xy#* } >/dev/null 2>&1
  ab mouse down >/dev/null 2>&1
  ab mouse up >/dev/null 2>&1
}
copied() { # copied <step>: select that step on block 0, click copy, compare the written text to the panel's textContent
  ev "$B[0].querySelectorAll('[role=tab]')[$1].click(); return 1" >/dev/null
  stub 'Promise.resolve()'
  click_copy
  # the Copied label lasts 1.4s and each eval round trip is slow under load, so the page itself records that it saw both
  until_true "window.__copied !== null && $B[0].querySelector('[role=status]').textContent === 'Copied' && (window.__sawCopied = $B[0].querySelector('button[aria-label=Copied]') !== null)" >/dev/null
  check "AC-3 copy writes step $(($1 + 1)): written text = that panel's textContent, and no other step's" "" eq "$(ev "const p = [...$B[0].querySelectorAll('[data-step]')]; return p.map((x) => x.textContent === window.__copied).join(',')")" "$([ "$1" = 0 ] && echo true,false,false || echo false,true,false)"
}
copied 0
check "AC-3 the copy button says Copied, the live region announces it" "" eq "$(ev "return window.__sawCopied")" true
# #199: the polite live region is emptied when the label resets, so the next copy changes it and is announced again
check "#199 the live region empties after the Copied label resets" "" eq "$(until_true "$B[0].querySelector('[role=status]').textContent === ''")" true
click_copy
check "#199 a second copy is announced again" "" eq "$(until_true "$B[0].querySelector('[role=status]').textContent === 'Copied'")" true
copied 1
fresh "$ARTICLE" 1280 800 light
stub "Promise.reject(new DOMException('denied', 'NotAllowedError'))"
click_copy
until_true "$B[0].querySelector('[role=status]').textContent !== ''" >/dev/null
check "AC-3 a refused write: label stays Copy code, the live region says Copy failed" "" eq "$(ev "return ($B[0].querySelector('button[aria-label=\"Copy code\"]') !== null) + '|' + $B[0].querySelector('[role=status]').textContent")" "true|Copy failed"
check "#199 Copy failed empties too, so a repeated failure is announced again" "" eq "$(until_true "$B[0].querySelector('[role=status]').textContent === ''")" true

# --- AC-4: reduced motion: the chosen (final) step shows, zero animations ---------------------------------------------
fresh "$ARTICLE" 1280 800 light reduced-motion
ev "$B[0].querySelectorAll('[role=tab]')[2].click(); return 1" >/dev/null
until_true "getComputedStyle($B[0].querySelectorAll('[data-step]')[2]).visibility === 'visible'" >/dev/null
check "AC-4 reduced motion: final step visible, steps 1-2 hidden, 0 animations (state|animations)" "" eq "$(ev "return [...$B[0].querySelectorAll('[data-step]')].map((p) => getComputedStyle(p).visibility[0]).join('') + '|' + document.getAnimations().length")" "hhv|0"

# --- AC-90: with Lenis on, a sideways wheel over an overflowing block scrolls the block, never the page --------------
fresh "$ARTICLE" 375 812 light
check "AC-90 Lenis is running" "" eq "$(until_true "document.documentElement.classList.contains('lenis')")" true
wheel() { # wheel <block> <dy> <dx>: real input at the block's code box centre; prints scrollLeft before|after and scrollY before|after
  local xy
  xy="$(ev "const box = $B[$1].querySelector('[data-code-box]'); box.scrollLeft = 0; box.scrollIntoView({ block: 'center' }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); const r = box.getBoundingClientRect(); return Math.round(r.x + r.width / 2) + ' ' + Math.round(r.y + r.height / 2)")"
  ab mouse move ${xy% *} ${xy#* } >/dev/null 2>&1
  local y0; y0="$(ev "return Math.round(scrollY)")"
  ab mouse wheel "$2" "$3" >/dev/null 2>&1
  # settle: wait until neither scrollLeft nor scrollY moved for 10 frames (cap 3s)
  ev "const box = $B[$1].querySelector('[data-code-box]'); let last = '', same = 0; const t = performance.now(); while (same < 10 && performance.now() - t < 3000) { await new Promise((r) => requestAnimationFrame(r)); const now = box.scrollLeft + ',' + scrollY; same = now === last ? same + 1 : 0; last = now; } return Math.round(box.scrollLeft) + '|' + $y0 + '|' + Math.round(scrollY)"
}
for blk in 0 1; do
  name=$([ $blk = 0 ] && echo "grouped" || echo "lone")
  check "AC-90 $blk: the $name block overflows at 375" "" eq "$(ev "const b = $B[$blk].querySelector('[data-code-box]'); return b.scrollWidth > b.clientWidth")" true
  got="$(wheel $blk 0 120)"
  check "AC-90 sideways wheel (dx 120) over the $name block: block scrolls, page still (left|y0|y)" "got $got" eq "$(gt "${got%%|*}" 0 && echo moved)|$(echo "$got" | awk -F'|' '{print ($2==$3)?"still":"jumped"}')" "moved|still"
  got="$(wheel $blk 12 120)"
  check "AC-90 trackpad swipe (dx 120, dy 12) over the $name block: block scrolls, page still (left|y0|y)" "got $got" eq "$(gt "${got%%|*}" 0 && echo moved)|$(echo "$got" | awk -F'|' '{print ($2==$3)?"still":"jumped"}')" "moved|still"
  got="$(wheel $blk 120 0)"
  check "AC-90 vertical wheel over the $name block scrolls the page (left|y0|y)" "got $got" eq "$(echo "$got" | awk -F'|' '{print ($3>$2)?"page":"stuck"}')" page
done

# --- INV-9 / R-4: at 320 the page never scrolls sideways; the long line scrolls inside its block ------------------------
fresh "$ARTICLE" 320 640 light
check "INV-9 no horizontal page scroll at 320" "" eq "$(ev "return document.documentElement.scrollWidth <= innerWidth")" true
got="$(wheel 1 0 200)"
check "INV-9 the lone block's long line scrolls inside the block at 320" "got $got" gt "${got%%|*}" 0
ab screenshot "$SHOTS_DIR/i51-codemorph-320-scrolled.png" >/dev/null 2>&1
fresh "$ARTICLE" 375 812 light
ev "$B[0].scrollIntoView({ block: 'start' }); return 1" >/dev/null
ab screenshot "$SHOTS_DIR/i51-codemorph-375.png" >/dev/null 2>&1
check "no console errors on the article" "" eq "$(console_errors)" 0

exit $failed
