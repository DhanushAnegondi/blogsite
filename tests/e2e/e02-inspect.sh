#!/usr/bin/env bash
# E02 inspect blocks (#50): AC-1 click, Enter, Space and tap toggle the block and flip aria-expanded; AC-2 Back, Forward and
# reload keep the open block and the scroll position, a fresh visit starts collapsed; AC-3 JavaScript off, the block still
# opens. Plus INV-6 (target size at 375 and 1280), the focus ring in both themes (also a hard load with the stored light
# theme), reduced motion, fast toggling and zero console errors.
# Needs a PRODUCTION server on the fixtures (Back goes through the router cache there):
#   CONTENT_DIR=tests/fixtures/content npm run build && CONTENT_DIR=tests/fixtures/content npx next start -p 3104
# Env: BASE_URL (default http://localhost:3104), SHOTS_DIR (default results/e02/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3104}"
SHOTS_DIR="${SHOTS_DIR:-results/e02/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e02-inspect-$$)"
NOJS="$SESSION-nojs"
ARTICLE=/writing/uj1-fixture
SUMMARY='details[data-inspect] > summary'
failed=0
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
abj() { agent-browser --session "$NOJS" "$@"; }
# Script as arguments or on stdin, run as an async IIFE (own scope; `await` and `return` allowed); one string result out.
ev() { { printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
evj() { { printf '(async () => {\n'; printf '%s' "$*"; printf '\n})()'; } | abj eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
ge() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a>=b)}'; }
trap 'ab close >/dev/null 2>&1 || true; abj close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <path> <width> <height> [media...]: a new page load, waiting until the inspect block has hydrated
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" "$3" >/dev/null 2>&1
  local path="$1"
  shift 3
  ab set media "${@:-light}" >/dev/null 2>&1
  ab console --clear >/dev/null 2>&1
  ab errors --clear >/dev/null 2>&1
  ab open "$BASE_URL$path" >/dev/null 2>&1 || ab open "$BASE_URL$path" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait --fn "document.querySelector('$SUMMARY')?.hasAttribute('aria-expanded')" >/dev/null 2>&1
}
# open|aria-expanded|stored open list|scrollY of the first block, on whichever page is showing
STATE_JS="const s=document.querySelector('$SUMMARY');if(!s)return 'none|'+location.pathname;return [s.parentElement.open,s.getAttribute('aria-expanded'),JSON.stringify(history.state&&history.state.inspectOpen||[]),Math.round(scrollY)].join('|')"
state() { ev "$STATE_JS"; }
st() { state | cut -d'|' -f1-3; } # without the scroll
wait_open() { ab wait --fn "(()=>{const s=document.querySelector('$SUMMARY');return !!s&&s.parentElement.open===$1&&s.getAttribute('aria-expanded')==='$1'&&JSON.stringify(history.state&&history.state.inspectOpen||[])==='$2'})()" >/dev/null 2>&1; }
console_errors() {
  local c e
  c="$(ab console 2>/dev/null | grep -c '^\[error\]')"
  e="$(ab errors --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{process.stdout.write(String(JSON.parse(s).data.errors.length))}catch(e){process.stdout.write('0')}})")"
  echo $((c + e))
}
go_home() { # a real click on the wordmark that is showing (the rail and the top bar each have one), then wait for `/`
  ev "const w=[...document.querySelectorAll('[data-wordmark]')].find((e)=>e.getBoundingClientRect().width>0);w.setAttribute('data-e2e-home','');return 'ok'" >/dev/null
  ab click "[data-e2e-home]" >/dev/null 2>&1
  ab wait --fn "location.pathname==='/'" >/dev/null 2>&1
}
tab_to_summary() { # keyboard-focus the first summary the way a reader does
  for _ in $(seq 1 40); do
    ab press Tab >/dev/null 2>&1
    [ "$(ev "return document.activeElement&&document.activeElement.matches('$SUMMARY')")" = true ] && return 0
  done
  return 1
}

# --- preflight --------------------------------------------------------------------------------------------------------
code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL$ARTICLE")"
if [ "$code" != 200 ]; then echo "FAIL preflight: $BASE_URL$ARTICLE answers $code. Build and start on CONTENT_DIR=tests/fixtures/content (header of this file)."; exit 1; fi
echo "PASS preflight: $BASE_URL$ARTICLE answers 200"

# --- AC-1: click, Enter, Space, tap -------------------------------------------------------------------------------------
for input in click Enter Space tap; do
  if [ "$input" = tap ]; then
    ab open about:blank >/dev/null 2>&1
    ab set device "iPhone 14" >/dev/null 2>&1
    ab console --clear >/dev/null 2>&1
    ab open "$BASE_URL$ARTICLE" >/dev/null 2>&1 || ab open "$BASE_URL$ARTICLE" >/dev/null 2>&1
    ab wait --load load >/dev/null 2>&1
    ab wait --fn "document.querySelector('$SUMMARY')?.hasAttribute('aria-expanded')" >/dev/null 2>&1
  else
    fresh "$ARTICLE" 1280 800
  fi
  check "AC-1 $input: starts collapsed, aria-expanded=false" "got $(st)" eq "$(st)" "false|false|[]"
  case "$input" in
    click) ab click "$SUMMARY" >/dev/null 2>&1 ;;
    tap) ab tap "$SUMMARY" >/dev/null 2>&1 ;;
    *) tab_to_summary || echo "FAIL $input: the summary is not reachable by Tab"; ab press "$input" >/dev/null 2>&1 ;;
  esac
  wait_open true '[0]'
  check "AC-1 $input opens the block and flips aria-expanded" "got $(st)" eq "$(st)" "true|true|[0]"
  case "$input" in
    click) ab click "$SUMMARY" >/dev/null 2>&1 ;;
    tap) ab tap "$SUMMARY" >/dev/null 2>&1 ;;
    *) ab press "$input" >/dev/null 2>&1 ;;
  esac
  wait_open false '[]'
  check "AC-1 $input closes it again" "got $(st)" eq "$(st)" "false|false|[]"
done
ab close >/dev/null 2>&1 || true # drop the phone emulation

# --- AC-1 / UX: fast toggling leaves the attribute, the element and the history entry in agreement --------------------------
fresh "$ARTICLE" 1280 800
ev "const s=document.querySelector('$SUMMARY');for(let i=0;i<7;i++)s.click();return 'ok'" >/dev/null
wait_open true '[0]'
check "fast toggling (7 clicks): open, aria-expanded true, one entry in history.state" "got $(st)" eq "$(st)" "true|true|[0]"
check "history.state keeps Next's own keys" "" eq "$(ev "return history.state.__NA===true&&!!history.state.__PRIVATE_NEXTJS_INTERNALS_TREE")" true

# --- INV-6: target size at 375 and 1280; focus ring in both themes -------------------------------------------------------
read -r -d '' HIT <<'JS'
const s = document.querySelector('details[data-inspect] > summary');
const r = s.getBoundingClientRect();
const pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 8, r.top + 8], [r.right - 8, r.top + 8], [r.left + 8, r.bottom - 8], [r.right - 8, r.bottom - 8]];
const hits = pts.filter(([x, y]) => { const e = document.elementFromPoint(x, y); return e === s || s.contains(e); }).length;
return Math.round(r.width) + 'x' + Math.round(r.height) + '|hits=' + hits + '/5|hscroll=' + (document.documentElement.scrollWidth > innerWidth);
JS
for w in 375 1280; do
  fresh "$ARTICLE" "$w" 812
  ab scrollintoview "$SUMMARY" >/dev/null 2>&1
  got="$(printf '%s' "$HIT" | ev)"
  wd="${got%%x*}"; ht="${got#*x}"; ht="${ht%%|*}"
  check "INV-6 summary at $w wide is at least 44x44 ($got)" "" ge "$(( ht < wd ? ht : wd ))" 44
  check "INV-6 every sampled point of the summary hits it at $w" "$got" eq "$(echo "$got" | grep -o 'hits=[0-9/]*')" "hits=5/5"
  check "no horizontal scroll at $w" "$got" eq "$(echo "$got" | grep -o 'hscroll=[a-z]*')" "hscroll=false"
done

read -r -d '' RING <<'JS'
const s = document.activeElement;
const cs = getComputedStyle(s);
const lum = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map(Number).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
return cs.outlineStyle + ' ' + cs.outlineWidth + ' ratio=' + ratio(cs.outlineColor, getComputedStyle(document.body).backgroundColor).toFixed(1);
JS
ring() { # ring <label> <os media> <stored theme or none>
  fresh "$ARTICLE" 1280 800 "$2"
  if [ "$3" != none ]; then ev "localStorage.setItem('theme','$3');return 'ok'" >/dev/null; ab reload >/dev/null 2>&1; ab wait --load load >/dev/null 2>&1; ab wait --fn "document.querySelector('$SUMMARY')?.hasAttribute('aria-expanded')" >/dev/null 2>&1; fi
  tab_to_summary
  got="$(printf '%s' "$RING" | ev)"
  r="${got##*ratio=}"
  check "focus ring on the summary, $1: 2px solid, contrast >= 3 ($got)" "" eq "$(echo "$got" | grep -c '^solid 2px')" 1
  check "focus ring contrast >= 3, $1" "$got" ge "$r" 3
}
ring "light OS, nothing stored" light none
ring "dark OS, nothing stored" dark none
ring "dark OS, hard load with stored light" dark light
ring "light OS, hard load with stored dark" light dark
ev "localStorage.removeItem('theme');return 'ok'" >/dev/null

# --- reduced motion --------------------------------------------------------------------------------------------------------
fresh "$ARTICLE" 1280 800 light
check "sourcetms 7 figures: the block is a 12px-radius box with a 1px gray-4 border, summary 14px/21px 500" "" eq "$(ev "const d=document.querySelector('details[data-inspect]');const c=getComputedStyle(d);const s=getComputedStyle(d.querySelector('summary'));const t=document.createElement('i');t.style.border='1px solid var(--color-gray-4)';d.append(t);const g4=getComputedStyle(t).borderTopColor;t.remove();return c.borderTopLeftRadius+'|'+c.borderTopWidth+'|'+(c.borderTopColor===g4)+'|'+s.fontSize+'/'+s.lineHeight+'/'+s.fontWeight")" "12px|1px|true|14px/21px/500"
check "motion: the chevron turns over a set duration" "" eq "$(ev "return getComputedStyle(document.querySelector('$SUMMARY'),'::after').transitionDuration!=='0s'")" true
fresh "$ARTICLE" 1280 800 light reduced-motion
check "reduced motion: the chevron has no transition" "" eq "$(ev "return getComputedStyle(document.querySelector('$SUMMARY'),'::after').transitionDuration")" "0s"
ab click "$SUMMARY" >/dev/null 2>&1
wait_open true '[0]'
check "reduced motion: still toggles" "got $(st)" eq "$(st)" "true|true|[0]"

# --- AC-2: Back, Forward, reload, a hard-load Back, a fresh visit -------------------------------------------------------------
fresh "$ARTICLE" 1280 500
ab click "$SUMMARY" >/dev/null 2>&1
wait_open true '[0]'
ab eval "window.scrollTo(0, 1500)" >/dev/null 2>&1
ab wait --fn "Math.abs(scrollY-1500)<=2" >/dev/null 2>&1
want="$(ev "return Math.round(scrollY)")"
go_home
ab back >/dev/null 2>&1
wait_open true '[0]'
ab wait --fn "Math.abs(scrollY-$want)<=2" >/dev/null 2>&1
check "AC-2 client Back to the article: block open, aria-expanded true" "got $(st)" eq "$(st)" "true|true|[0]"
got="$(ev "return Math.round(scrollY)")"
check "AC-2 client Back restores the scroll position ($want)" "got $got" eq "$got" "$want"
ab forward >/dev/null 2>&1
ab wait --fn "location.pathname==='/'" >/dev/null 2>&1
ab back >/dev/null 2>&1
wait_open true '[0]'
check "AC-2 Forward then Back again: still open" "got $(st)" eq "$(st)" "true|true|[0]"
ab reload >/dev/null 2>&1
ab wait --load load >/dev/null 2>&1
wait_open true '[0]'
check "AC-2 reload: still open" "got $(st)" eq "$(st)" "true|true|[0]"
ab set viewport 1280 900 >/dev/null 2>&1
check "AC-2 a taller window keeps it open" "got $(st)" eq "$(st)" "true|true|[0]"
# a full page load in between (the document is gone): Back must still restore from the history entry
ab open "$BASE_URL/about" >/dev/null 2>&1
ab wait --load load >/dev/null 2>&1
ab back >/dev/null 2>&1
ab wait --fn "location.pathname==='$ARTICLE'" >/dev/null 2>&1
wait_open true '[0]'
check "AC-2 Back across a full page load: still open" "got $(st)" eq "$(st)" "true|true|[0]"
# closing it is remembered as well, and a fresh visit through a link starts collapsed
ab click "$SUMMARY" >/dev/null 2>&1
wait_open false '[]'
go_home
ab back >/dev/null 2>&1
wait_open false '[]'
check "AC-2 a block closed before leaving is closed after Back" "got $(st)" eq "$(st)" "false|false|[]"
ab click "$SUMMARY" >/dev/null 2>&1
wait_open true '[0]'
go_home
ab click "a[href=\"$ARTICLE\"]" >/dev/null 2>&1
ab wait --fn "location.pathname==='$ARTICLE'&&document.querySelector('$SUMMARY')?.hasAttribute('aria-expanded')" >/dev/null 2>&1
check "AC-2 a fresh visit (new history entry) starts collapsed" "got $(st)" eq "$(st)" "false|false|[]"
check "no console or page errors through the Back flows" "got $(console_errors)" eq "$(console_errors)" 0

# --- evidence ------------------------------------------------------------------------------------------------------------------
fresh "$ARTICLE" 1280 800
ab click "$SUMMARY" >/dev/null 2>&1
wait_open true '[0]'
ab screenshot "$SHOTS_DIR/inspect-1280.png" >/dev/null 2>&1
fresh "$ARTICLE" 375 812
ab click "$SUMMARY" >/dev/null 2>&1
wait_open true '[0]'
ab screenshot "$SHOTS_DIR/inspect-375.png" >/dev/null 2>&1
echo "info  screenshots in $SHOTS_DIR"

# --- AC-3: JavaScript off (every script request aborted; the server HTML is all there is) ----------------------------------------
abj open about:blank >/dev/null 2>&1
abj set viewport 1280 800 >/dev/null 2>&1
abj network route "*" --abort --resource-type script >/dev/null 2>&1
abj open "$BASE_URL$ARTICLE" >/dev/null 2>&1 || abj open "$BASE_URL$ARTICLE" >/dev/null 2>&1
abj wait --load load >/dev/null 2>&1
NOJS_STATE="const s=document.querySelector('$SUMMARY');return [s.parentElement.open,s.hasAttribute('aria-expanded'),typeof window.next]. join('|')"
check "AC-3 no script ran: collapsed, no aria-expanded added, no Next runtime" "got $(evj "$NOJS_STATE")" eq "$(evj "$NOJS_STATE")" "false|false|undefined"
abj click "$SUMMARY" >/dev/null 2>&1
check "AC-3 JavaScript off: a click opens the block" "got $(evj "$NOJS_STATE")" eq "$(evj "$NOJS_STATE")" "true|false|undefined"
check "AC-3 its text is visible" "" eq "$(evj "const d=document.querySelector('details[data-inspect]');const p=d.querySelector('summary ~ div p');return p.getBoundingClientRect().height>0&&getComputedStyle(p).visibility==='visible'")" true
abj click "$SUMMARY" >/dev/null 2>&1
check "AC-3 JavaScript off: a second click closes it" "got $(evj "$NOJS_STATE")" eq "$(evj "$NOJS_STATE")" "false|false|undefined"
abj focus "$SUMMARY" >/dev/null 2>&1
abj press Enter >/dev/null 2>&1
check "AC-3 JavaScript off: Enter opens it" "got $(evj "$NOJS_STATE")" eq "$(evj "$NOJS_STATE")" "true|false|undefined"
abj network unroute >/dev/null 2>&1

if [ "$failed" = 0 ]; then echo "ALL PASS"; else echo "SOME FAILED"; exit 1; fi
