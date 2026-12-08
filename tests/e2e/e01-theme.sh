#!/usr/bin/env bash
# E01 theme control and press lens flow (#21): click/Enter/tap flip, stored choice, OS default, press scale + lens
# timings, selection hides the lens, reduced motion, 44px target, screenshots.
# Needs a running dev server: npm run dev -- -p 3102   (page: /lab/theme, dev only)
# Env: BASE_URL (default http://localhost:3102), SHOTS_DIR (default results/e01/shots).
# No -e: every check prints PASS/FAIL. Timings are read inside the page (rAF sampler + event timestamps), so agent-browser
# latency cannot skew them.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3102}"
SHOTS_DIR="${SHOTS_DIR:-results/e01/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e01-theme-$$)"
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

LIGHT="rgb(252, 252, 252)"
DARK="rgb(17, 17, 17)"
TOGGLE='[data-theme-toggle]'

open_page() { # the first navigation after a compile can abort; retry
  ab open "$BASE_URL/lab/theme" >/dev/null 2>&1 || ab open "$BASE_URL/lab/theme" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait "$TOGGLE" >/dev/null 2>&1
}
bg() { ev "return getComputedStyle(document.body).backgroundColor"; }
stored() { ev "return localStorage.getItem('theme') || 'none'"; }
attr() { ev "return document.documentElement.dataset.theme"; }
center() { ev "const r=document.querySelector('$1').getBoundingClientRect();return Math.round(r.left+r.width/2)+' '+Math.round(r.top+r.height/2)"; }
# Row scale as the product of the CSS scale property and the transform matrix (either may carry it).
SCALE_FN='const sc=(el)=>{const s=getComputedStyle(el);const m=s.transform==="none"?1:parseFloat(s.transform.slice(7));const p=s.scale==="none"?1:parseFloat(s.scale);return +(m*p).toFixed(4)};'
fresh() { # fresh <media...>: clear storage, set the OS media, load the page
  ab open about:blank >/dev/null 2>&1
  ab set viewport 1280 800 >/dev/null 2>&1
  ab set media "$@" >/dev/null 2>&1
  open_page || { echo "FAIL open $BASE_URL/lab/theme: navigation failed"; exit 1; }
  ev "localStorage.clear();return 'ok'" >/dev/null
  open_page
}

# --- the rest state: light OS, nothing stored -------------------------------------------------------------------
fresh light
check "OS light and nothing stored: light background" "got $(bg)" eq "$(bg)" "$LIGHT"
got="$(ev "const r=document.querySelector('$TOGGLE').getBoundingClientRect();return r.width+'x'+r.height")"
check "Fitts: the control is 44x44" "got $got" eq "$got" "44x44"
got="$(ev "const b=document.querySelector('$TOGGLE');return b.tagName+'/'+b.getAttribute('aria-label')+'/'+b.getAttribute('aria-pressed')")"
check "real button, aria-label, aria-pressed=false in light" "got $got" eq "$got" "BUTTON/Dark mode/false"
ab screenshot "$SHOTS_DIR/theme-light-1280.png" >/dev/null 2>&1

# --- AC-1: click, Enter, tap ------------------------------------------------------------------------------------
ab click "$TOGGLE" >/dev/null 2>&1
sleep 0.3
check "AC-1 click: background goes dark" "got $(bg)" eq "$(bg)" "$DARK"
check "AC-1 click: localStorage.theme is dark" "got $(stored)" eq "$(stored)" dark
check "AC-1 click: aria-pressed is true" "got $(ev "return document.querySelector('$TOGGLE').getAttribute('aria-pressed')")" eq "$(ev "return document.querySelector('$TOGGLE').getAttribute('aria-pressed')")" true
ab focus "$TOGGLE" >/dev/null 2>&1
ab press Enter >/dev/null 2>&1
sleep 0.3
check "AC-1 Enter: background goes light" "got $(bg)" eq "$(bg)" "$LIGHT"
check "AC-1 Enter: localStorage.theme is light" "got $(stored)" eq "$(stored)" light
ab tap "$TOGGLE" >/dev/null 2>&1
sleep 0.3
check "AC-1 tap: background goes dark" "got $(bg)" eq "$(bg)" "$DARK"
check "AC-1 tap: localStorage.theme is dark" "got $(stored)" eq "$(stored)" dark
check "one control on the page (created once)" "" eq "$(ev "return document.querySelectorAll('$TOGGLE').length")" 1

# Doherty: a click to a painted new background in under 400ms, timed inside the page.
got="$(ev "
const b=document.querySelector('$TOGGLE');const t0=performance.now();b.click();
await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
return (performance.now()-t0).toFixed(0)+'/'+getComputedStyle(document.body).backgroundColor")"
check "Doherty: switch painted within 400ms of activation" "got $got" le "${got%%/*}" 400
check "Doherty: the click flipped dark to light" "got $got" eq "${got#*/}" "$LIGHT"
ab click "$TOGGLE" >/dev/null 2>&1 # back to dark for the reload checks
sleep 0.2

# --- reload keeps the choice, never flashes ---------------------------------------------------------------------
open_page
check "reload keeps dark (stored wins over light OS)" "got $(attr)/$(bg)" eq "$(attr)/$(bg)" "dark/$DARK"
got="$(ev "const h=document.documentElement.outerHTML;const head=h.indexOf('<script');return head>-1&&head<h.indexOf('<body')?'inline-head-script':'missing'")"
check "no flash: the theme script runs in <head>, before the body" "got $got" eq "$got" inline-head-script
ab click "$TOGGLE" >/dev/null 2>&1
sleep 0.2
open_page
check "reload keeps light (stored wins over light OS)" "got $(attr)" eq "$(attr)" light

# --- follows the OS when nothing is stored ----------------------------------------------------------------------
fresh dark
check "OS dark and nothing stored: dark on load" "got $(attr)/$(bg)" eq "$(attr)/$(bg)" "dark/$DARK"
check "following the OS writes nothing to storage" "got $(stored)" eq "$(stored)" none
got="$(ev "return document.querySelector('$TOGGLE').getAttribute('aria-pressed')")"
check "OS dark: control shows pressed" "got $got" eq "$got" true
ab hover "$TOGGLE" >/dev/null 2>&1
sleep 0.5
got="$(ev "const s=document.querySelector('[data-tooltip-surface]');return s.dataset.state+'/'+s.querySelector('[data-active]').innerText.trim()")"
check "tooltip shows the label on hover" "got $got" eq "$got" "open/Dark mode"
ab mouse move 5 5 >/dev/null 2>&1
ab screenshot "$SHOTS_DIR/theme-dark-1280.png" >/dev/null 2>&1

# --- AC-2: press and hold a row ---------------------------------------------------------------------------------
# In-page probe: stamps pointerdown/up, samples row scale + lens state every frame.
ev "
$SCALE_FN
const row=document.querySelector('[data-row]'),lens=document.querySelector('[data-press-lens]'),disp=document.querySelector('feDisplacementMap');
window.__p={down:0,up:0,grown:0,rowSettled:0,shrunk:0,hiddenAt:0,minScale:1,sel:[]};
document.addEventListener('pointerdown',()=>{__p.down=performance.now()},true);
document.addEventListener('pointerup',()=>{__p.up=performance.now()},true);
document.addEventListener('selectionchange',()=>{const s=getSelection();if(s&&!s.isCollapsed)__p.sel.push(lens.hidden)});
(function f(){const now=performance.now(),s=sc(row),d=parseFloat(disp.getAttribute('scale'));
 __p.minScale=Math.min(__p.minScale,s);
 if(__p.down&&!__p.up){ if(!__p.rowSettled&&s<=0.9705)__p.rowSettled=now-__p.down; if(!__p.grown&&d>=23.99)__p.grown=now-__p.down; }
 if(__p.up){ if(!__p.shrunk&&lens.hidden)__p.shrunk=now-__p.up; }
 requestAnimationFrame(f)})();
return 'ok'" >/dev/null
pos="$(center '[data-row]')"
ab mouse move ${pos% *} ${pos#* } >/dev/null 2>&1
ab mouse down >/dev/null 2>&1
sleep 0.4
got="$(ev "$SCALE_FN return sc(document.querySelector('[data-row]'))+'/'+document.querySelector('[data-press-lens]').hidden")"
check "AC-2 held: row at scale 0.97, lens visible" "got scale/hidden $got" eq "$got" "0.97/false"
got="$(ev "return __p.grown.toFixed(0)")"
check "AC-2 lens grows in 150ms (+-30)" "took ${got}ms" ge "$got" 120
check "AC-2 lens grows in 150ms (+-30) upper" "took ${got}ms" le "$got" 185
got="$(ev "return __p.rowSettled.toFixed(0)")"
check "AC-2 row scale lands within 150ms" "took ${got}ms" le "$got" 185
got="$(ev "const l=document.querySelector('[data-press-lens]').getBoundingClientRect();return Math.round(l.width)+'x'+Math.round(l.height)")"
check "lens is the 128px circle" "got $got" eq "$got" "128x128"
ab screenshot "$SHOTS_DIR/press-lens-dark-1280.png" >/dev/null 2>&1
ab mouse up >/dev/null 2>&1
sleep 0.5
got="$(ev "return __p.shrunk.toFixed(0)")"
check "AC-2 lens shrinks in 180ms (+-30)" "took ${got}ms" ge "$got" 150
check "AC-2 lens shrinks in 180ms (+-30) upper" "took ${got}ms" le "$got" 215
got="$(ev "$SCALE_FN return sc(document.querySelector('[data-row]'))+'/'+document.querySelector('[data-press-lens]').hidden")"
check "AC-2 released: row back to 1, lens hidden" "got $got" eq "$got" "1/true"

# --- buttons: the theme control and a plain button scale 0.97, never stacked ------------------------------------
for sel in "$TOGGLE" "[data-lab-button]"; do
  pos="$(center "$sel")"
  ab mouse move ${pos% *} ${pos#* } >/dev/null 2>&1
  ab mouse down >/dev/null 2>&1
  sleep 0.4
  got="$(ev "$SCALE_FN return sc(document.querySelector('$sel'))")"
  check "press on $sel: scale 0.97, not stacked" "got $got" eq "$got" 0.97
  ab mouse up >/dev/null 2>&1
  sleep 0.4
done
ab mouse move 5 5 >/dev/null 2>&1

# a text field gets no lens
pos="$(center 'input[data-press]')"
ab mouse move ${pos% *} ${pos#* } >/dev/null 2>&1
ab mouse down >/dev/null 2>&1
sleep 0.3
got="$(ev "return document.querySelector('[data-press-lens]').hidden")"
check "press inside a text field: no lens" "hidden=$got" eq "$got" true
ab mouse up >/dev/null 2>&1

# --- AC-3: a text selection starts while the lens shows ---------------------------------------------------------
ev "window.__p.sel=[];return 'ok'" >/dev/null
box="$(ev "const r=document.querySelector('[data-row]').getBoundingClientRect();return Math.round(r.left+14)+' '+Math.round(r.top+r.height/2)+' '+Math.round(r.left+r.width-40)")"
read -r bx by bx2 <<< "$box"
ab mouse move "$bx" "$by" >/dev/null 2>&1
ab mouse down >/dev/null 2>&1
sleep 0.25
check "AC-3 before the drag the lens shows" "" eq "$(ev "return document.querySelector('[data-press-lens]').hidden")" false
ab mouse move "$bx2" "$by" --steps 12 >/dev/null 2>&1
sleep 0.15
got="$(ev "return getSelection().toString().length>0")"
check "AC-3 the drag selected text" "got $got" eq "$got" true
got="$(ev "return __p.sel.length>0&&__p.sel.every(Boolean)?'hidden-in-same-task':'late/'+__p.sel.join(',')")"
check "AC-3 lens already hidden when the selection event reaches other listeners" "got $got" eq "$got" hidden-in-same-task
got="$(ev "return document.querySelector('[data-press-lens]').hidden")"
check "AC-3 lens stays hidden during the selection" "hidden=$got" eq "$got" true
ab mouse up >/dev/null 2>&1
ev "getSelection().removeAllRanges();return 'ok'" >/dev/null

# --- AC-4: reduced motion ---------------------------------------------------------------------------------------
fresh dark reduced-motion
pos="$(center '[data-row]')"
ab mouse move ${pos% *} ${pos#* } >/dev/null 2>&1
ab mouse down >/dev/null 2>&1
sleep 0.4
got="$(ev "$SCALE_FN return sc(document.querySelector('[data-row]'))+'/'+document.querySelector('[data-press-lens]').hidden")"
check "AC-4 reduced motion: no scale, no lens" "got scale/hidden $got" eq "$got" "1/true"
ab mouse up >/dev/null 2>&1
ab click "$TOGGLE" >/dev/null 2>&1
sleep 0.1
check "AC-4 reduced motion: the switch still happens at once" "got $(bg)" eq "$(bg)" "$LIGHT"

# --- phone, 375x812 ---------------------------------------------------------------------------------------------
ab set viewport 375 812 >/dev/null 2>&1
ab set media dark >/dev/null 2>&1
open_page
ab screenshot "$SHOTS_DIR/theme-dark-375.png" >/dev/null 2>&1
got="$(ev "return document.documentElement.scrollWidth<=window.innerWidth")"
check "phone: no horizontal scroll" "got $got" eq "$got" true

[ "$failed" -eq 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit "$failed"
