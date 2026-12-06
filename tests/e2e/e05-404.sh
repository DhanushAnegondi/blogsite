#!/usr/bin/env bash
# E05 404 flow (#39): an unknown route answers HTTP 404 with the no-signal QSL card, the requested path, one line,
# "Go to the index" first in main, the search key hint and the image trail.
# Needs a production server (AC-1 is a status under `next start`): npm run build && npx next start -p 3102
# Env: BASE_URL (default http://localhost:3102), SHOTS_DIR (default results/e05/shots).
# No -e: every check prints PASS/FAIL. Waits are on conditions, never fixed ms thresholds.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3102}"
SHOTS_DIR="${SHOTS_DIR:-results/e05/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e05-404)"
failed=0

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { ab eval "$1" 2>/dev/null | tail -1 | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
waitf() { ab wait --fn "$1" >/dev/null 2>&1; }
trap 'ab close >/dev/null 2>&1 || true' EXIT
mkdir -p "$SHOTS_DIR"

status() { curl -s -o /dev/null -w '%{http_code}' "$BASE_URL$1"; }

# open_404 <path>: load it and wait until the card knows the path (hydrated).
open_404() {
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  waitf "!!document.querySelector('[data-not-found-line]')&&!document.querySelector('[data-not-found-line]').textContent.startsWith('Nothing here')"
}

# AC-1: HTTP 404 under next start, for any unknown route; real pages stay 200.
check "AC-1 /writing/atlas answers 404" "got $(status /writing/atlas)" eq "$(status /writing/atlas)" 404
check "AC-1 a deep unknown route answers 404" "" eq "$(status /a/b/c/d)" 404
check "AC-1 an unknown route with a query answers 404" "" eq "$(status '/writing/atlas?x=1')" 404
check "AC-1 the index still answers 200" "" eq "$(status /)" 200
html="$(curl -s "$BASE_URL/writing/atlas")"
check "no JavaScript: the server HTML is the card with 'Nothing here.' (never the prerender path)" "" grep -q 'Nothing here\.' <<<"$html"
check "no JavaScript: Go to the index is in the HTML as a link to /" "" grep -Eq '<a[^>]*href="/"[^>]*>Go to the index' <<<"$html"

ab open about:blank >/dev/null 2>&1
ab set viewport 1280 800 >/dev/null 2>&1
ab set media dark >/dev/null 2>&1
ab storage local clear >/dev/null 2>&1
open_404 /writing/atlas || { echo "FAIL open $BASE_URL/writing/atlas: the card never got the path"; exit 1; }

# AC-2: the card.
SVG='document.querySelector("main figure svg")'
label="$(ev "$SVG.getAttribute('aria-label')")"
for f in "Call sign NO SIGNAL" "Ch 404" "Ur Sig 0" "Remarks: /WRITING/ATLAS."; do
  check "AC-2 card label reads '$f'" "label: $label" grep -qF -- "$f" <<<"$label"
done
got="$(ev "(()=>{const s=$SVG;const p=(n)=>s.querySelectorAll('[data-qsl=\"'+n+'\"]').length;return [p('call-sign'),p('pen'),p('box'),p('sticker')].join(',')})()")"
check "AC-2 call sign, 3 pen values (Ch, Sig, Remarks), 9 empty S-meter boxes, the sticker" "got $got" eq "$got" "1,3,9,1"
check "AC-2 the sticker is the 160px hello" "" eq "$(ev "$SVG.querySelector('[data-qsl=sticker]').getAttribute('href')")" "/stickers/hello-160@2x.webp"
check "AC-2 the stock is lilac" "" eq "$(ev "getComputedStyle($SVG.querySelector('[data-qsl=stock]')).fill")" "rgb(195, 166, 232)"
cap="$(ev "document.querySelector('main figcaption').textContent")"
check "AC-2 caption prints the exact path" "caption: $cap" eq "$cap" "No signal · Ch 404 · Ur Sig 0 · Remarks /writing/atlas"
check "AC-2 one line of text names the path" "" eq "$(ev "document.querySelector('[data-not-found-line]').textContent")" "Nothing at /writing/atlas. The index lists everything that is live."
check "AC-2 the page is a single main with a page title for screen readers" "" eq "$(ev "[document.querySelectorAll('main').length,document.querySelector('main h1').textContent,document.title].join('|')")" "1|Page not found|No signal"
hint="$(ev "document.querySelector('[data-not-found-hint]').textContent")"
check "UX Jakob: the search key hint prints Ctrl K or Cmd K" "hint: $hint" grep -Eq 'press (Ctrl K|⌘ K) to search' <<<"$hint"

# The path follows the address, not the prerender: other paths, a long path, a path that needs folding.
open_404 "/weird%20path/a-very-long-requested-path-that-keeps-going/and-going/and-going"
rem="$(ev "(()=>{const m=/Remarks: (\S+)\. Other/.exec($SVG.getAttribute('aria-label'));return m?Array.from(m[1]).length:0})()")"
check "AC-2 a long path is folded to 40 characters in Remarks" "length: $rem" eq "$rem" 40
cap="$(ev "document.querySelector('main figcaption').textContent")"
check "AC-2 the caption still prints the long path unchanged" "caption: $cap" grep -qF -- "Remarks /weird%20path/a-very-long-requested-path-that-keeps-going/and-going/and-going" <<<"$cap"
# Client navigation to an unknown route (not a hard load) shows the new path too.
ab open "$BASE_URL/" >/dev/null 2>&1
waitf "location.pathname==='/'&&document.querySelector('main h1')?.textContent==='Writing'"
ev "window.next.router.push('/nope/here')" >/dev/null
check "AC-2 a client-side navigation to an unknown route shows that path" "" waitf "document.querySelector('[data-not-found-line]')?.textContent.startsWith('Nothing at /nope/here.')"

# AC-3 keyboard: skip link, then Tab lands on "Go to the index", the first link in main; Enter goes to /.
open_404 /writing/atlas
check "AC-3 Go to the index is the first link in main" "" eq "$(ev "document.querySelector('main a').textContent")" "Go to the index"
check "AC-3 it points at /" "" eq "$(ev "document.querySelector('main a').getAttribute('href')")" "/"
ab press Tab >/dev/null 2>&1
check "AC-3 first Tab is the skip link" "" eq "$(ev "document.activeElement.hasAttribute('data-skip-link')")" true
ab press Enter >/dev/null 2>&1
check "AC-3 the skip link moves focus to main" "" eq "$(ev "document.activeElement.id")" main
ab press Tab >/dev/null 2>&1
check "AC-3 the next Tab lands on Go to the index" "" eq "$(ev "document.activeElement.textContent")" "Go to the index"
check "AC-3 focus ring is a 2px solid outline (dark)" "" eq "$(ev "(()=>{const c=getComputedStyle(document.activeElement);return c.outlineStyle+' '+c.outlineWidth+' '+(c.outlineColor!==getComputedStyle(document.body).backgroundColor)})()")" "solid 2px true"
ab screenshot "$SHOTS_DIR/i39-404-dark-1280.png" >/dev/null 2>&1
ab press Enter >/dev/null 2>&1
check "AC-3 Enter lands on /" "" waitf "location.pathname==='/'&&document.querySelector('main h1')?.textContent==='Writing'"

# Fitts: 44px at both widths, in both themes; the focus ring shows on a hard load with the stored light theme.
for theme in dark light; do
  for w in 1280 375; do
    ab set viewport "$w" 812 >/dev/null 2>&1
    ab storage local set theme "$theme" >/dev/null 2>&1
    open_404 /writing/atlas
    got="$(ev "(()=>{const r=document.querySelector('main a').getBoundingClientRect();return [Math.round(r.width)>=44,Math.round(r.height)>=44].join(',')})()")"
    check "Fitts: Go to the index is at least 44x44 at $w wide ($theme)" "got $got" eq "$got" "true,true"
    got="$(ev "(()=>{const d=document.documentElement;return [d.scrollWidth<=d.clientWidth,document.documentElement.dataset.theme||'?'].join(',')})()")"
    check "no horizontal scroll at $w wide ($theme)" "got $got" eq "${got%%,*}" true
    if [ "$w" = 375 ]; then
      check "phone: the card fills the column (width at least 288)" "" eq "$(ev "document.querySelector('main figure svg').getBoundingClientRect().width>=288")" true
      check "phone: the key hint is hidden (no keyboard), like the search button's" "" eq "$(ev "getComputedStyle(document.querySelector('[data-not-found-hint]')).display")" none
    else
      check "wide: the key hint shows" "" eq "$(ev "getComputedStyle(document.querySelector('[data-not-found-hint]')).display!=='none'")" true
    fi
    ab screenshot "$SHOTS_DIR/i39-404-$theme-$w.png" >/dev/null 2>&1
  done
  # Hard load, keyboard focus ring in this theme.
  ab set viewport 1280 800 >/dev/null 2>&1
  open_404 /writing/atlas
  ab press Tab >/dev/null 2>&1
  ab press Enter >/dev/null 2>&1
  ab press Tab >/dev/null 2>&1
  got="$(ev "(()=>{const a=document.activeElement,c=getComputedStyle(a);return [a.textContent,c.outlineStyle,c.outlineWidth,c.outlineColor!==getComputedStyle(document.body).backgroundColor].join('|')})()")"
  check "focus ring is visible on a hard load ($theme)" "got $got" eq "$got" "Go to the index|solid|2px|true"
done
ab storage local clear >/dev/null 2>&1

# AC-4: fine pointer, wide tier: the trail follows the pointer around the card, never over it.
ab set viewport 1280 800 >/dev/null 2>&1
ab set media dark >/dev/null 2>&1
open_404 /writing/atlas
check "AC-4 the trail overlay mounts on the 404" "" waitf "!!document.querySelector('[data-trail-overlay]')"
ev "(()=>{const t=window.__t={n:0,pos:[]};const o=document.querySelector('[data-trail-overlay]');new MutationObserver((m)=>{for(const r of m)for(const n of r.addedNodes)if(n.nodeType===1&&n.matches('[data-trail-item]')){t.n++;t.pos.push([parseFloat(n.style.left),parseFloat(n.style.top)])}}).observe(o,{childList:true});return 'armed'})()" >/dev/null
card="$(ev "(()=>{const r=document.querySelector('main figure').getBoundingClientRect();return [r.left,r.top,r.right,r.bottom].map(Math.round).join(' ')})()")"
set -- $card
cx=$(( ($1 + $3) / 2 )); cy=$(( ($2 + $4) / 2 ))
# On the card first (drops the anchor), then out to the right of it, and a long sweep around it.
ab mouse move "$cx" "$cy" >/dev/null 2>&1
ab mouse move "$(( cx + 40 ))" "$cy" --duration 200 --steps 10 >/dev/null 2>&1
check "AC-4 moving over the card adds no sticker" "got $(ev 'window.__t.n')" eq "$(ev 'window.__t.n')" 0
ab mouse move "$(( $3 + 60 ))" "$2" >/dev/null 2>&1
ab mouse move "$(( $3 + 60 ))" "$(( $4 ))" --duration 500 --steps 30 >/dev/null 2>&1
ab mouse move "$(( $3 + 380 ))" "$(( $4 ))" --duration 500 --steps 30 >/dev/null 2>&1
n="$(ev 'window.__t.n')"
check "AC-4 moving around the card adds stickers (at least 4)" "got $n" test "${n:-0}" -ge 4
check "AC-4 no sticker lands on the card" "" eq "$(ev "(()=>{const r=document.querySelector('main figure').getBoundingClientRect();return window.__t.pos.every((p)=>!(p[0]>=r.left&&p[0]<=r.right&&p[1]>=r.top&&p[1]<=r.bottom))})()")" true
ab screenshot "$SHOTS_DIR/i39-404-trail-1280.png" >/dev/null 2>&1
# Touch and reduced motion: no trail.
ab set media dark reduced-motion >/dev/null 2>&1
check "AC-4 reduced motion (live): the overlay is removed" "" waitf "!document.querySelector('[data-trail-overlay]')"
ab set media dark >/dev/null 2>&1
ab set device "iPhone 14" >/dev/null 2>&1
open_404 /writing/atlas
check "AC-4 touch: no overlay, no trail node" "" eq "$(ev "document.querySelectorAll('[data-trail-item],[data-trail-overlay]').length")" 0

[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }

