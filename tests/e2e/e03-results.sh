#!/usr/bin/env bash
# E03 palette results (#62): the empty query lists 3 Articles, 4 Series and Switch theme (AC-1); `pipeline` caps the box
# at 8 fully visible rows plus their labels and scrolls (AC-2); arrows move the selection, the input names it, the plate
# sits on it (AC-3); a typo'd heading word and Enter land the heading at --anchor-offset, from / and from the same article,
# at 1280 and 375 (AC-4); a nonsense query shows the zoom sticker and the exact line, Actions stay (AC-5); every keystroke
# updates the list in < 400ms (AC-6); the polite status reads each state (AC-7); one style for every group (similarity);
# touch tap; reduced motion; and the edge checks of ledger/plans/e03/62.md (index late or failing, IME, clamps, quotes,
# truncation, 320px, focus after a Search click).
# Needs a dev server on the search fixture:
#   CONTENT_DIR=tests/fixtures/search-content npm run dev -- -p 3103
# Env: BASE_URL (default http://localhost:3103), SHOTS_DIR (default results/e03/shots).
# No -e: every check prints PASS/FAIL. Waits are conditions (dialog open, status text, heading landed), never a fixed threshold.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3103}"
SHOTS_DIR="${SHOTS_DIR:-results/e03/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e03-results-$$)"
failed=0
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
# Git Bash rewrites a lone "/" (and "/ab") into a Windows path; keys and selectors go through untouched.
ab() { MSYS2_ARG_CONV_EXCL='*' agent-browser --session "$SESSION" "$@"; }
ev() { { printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
trap 'ab network unroute >/dev/null 2>&1; ab close >/dev/null 2>&1 || true' EXIT

blank() { # blank <width> <height> [media...]: about:blank at a size, before any route is set
  local w="$1" h="$2"
  shift 2
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$w" "$h" >/dev/null 2>&1
  ab set media "${THEME:-light}" "$@" >/dev/null 2>&1
}
visit() { # visit <path>: open and wait for hydration
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait --fn "document.querySelector('[data-theme-toggle]')!==null" >/dev/null 2>&1
}
fresh() { blank "$2" "$3" "${@:4}"; visit "$1"; }
until_open() { ev "const d=()=>document.querySelector('[data-palette-dialog]');for(let i=0;i<200;i++){const p=document.querySelector('[data-palette-panel]');if(d()?.open&&p&&p.getAnimations().length===0)return 'open';await new Promise(r=>setTimeout(r,50))}return 'timeout'"; }
until_closed() { ev "for(let i=0;i<200;i++){const d=document.querySelector('[data-palette-dialog]');if(!d||!d.open)return 'closed';await new Promise(r=>setTimeout(r,50))}return 'timeout'"; }
open_k() { ab press Control+k >/dev/null 2>&1; until_open >/dev/null; }
STATUS="document.querySelector('[data-palette-dialog] [role=status]')"
# Wait (up to 10s) until the status reads exactly $1 (the index has landed and the list rendered for the query).
until_status() { ev "for(let i=0;i<200;i++){if($STATUS?.textContent===\`$1\`)return 'ok';await new Promise(r=>setTimeout(r,50))}return 'timeout: '+$STATUS?.textContent"; }
query() { ab fill "[data-palette-input]" "$1" >/dev/null 2>&1; until_status "$2" >/dev/null; }
OPTS="[...document.querySelectorAll('[data-results] [role=listbox] [role=option]')]"
selected() { ev "const o=$OPTS;return o.findIndex(x=>x.getAttribute('aria-selected')==='true')+'|'+(document.querySelector('[data-palette-input]').getAttribute('aria-activedescendant')===o.find(x=>x.getAttribute('aria-selected')==='true')?.id)"; }
# Plate settled on the selected row: its rect equals the row's within 1px on x, y, width and height.
PLATE="const p=document.querySelector('[data-results] [data-plate]');for(let i=0;i<100&&p.getAnimations().length;i++)await new Promise(r=>setTimeout(r,20));const s=$OPTS.find(x=>x.getAttribute('aria-selected')==='true'),a=p.getBoundingClientRect(),b=s.getBoundingClientRect();return p.hasAttribute('data-shown')+'|'+(Math.abs(a.x-b.x)<=1&&Math.abs(a.y-b.y)<=1&&Math.abs(a.width-b.width)<=1&&Math.abs(a.height-b.height)<=1)"
# Contrast of the plate's inset outline against the panel, and whether the plate carries a fill: ok, or the ratio and the fill alpha.
PLATE_RING="const p=document.querySelector('[data-results] [data-plate]');for(let i=0;i<100&&p.getAnimations().length;i++)await new Promise(r=>setTimeout(r,20));const rgb=(t)=>t.match(/rgba?\([^)]+\)/)[0].match(/[\d.]+/g).map(Number);const L=(c)=>{const f=c.slice(0,3).map(v=>{v/=255;return v<=0.03928?v/12.92:((v+0.055)/1.055)**2.4});return 0.2126*f[0]+0.7152*f[1]+0.0722*f[2]};const pb=rgb(getComputedStyle(document.querySelector('[data-palette-panel]')).backgroundColor),sh=rgb(getComputedStyle(p).boxShadow),al=sh.length<4?1:sh[3],on=sh.slice(0,3).map((v,i)=>v*al+pb[i]*(1-al));const a=L(on),b=L(pb);const fill=rgb(getComputedStyle(p).backgroundColor);const ratio=(Math.max(a,b)+0.05)/(Math.min(a,b)+0.05);return ratio>=3&&(fill.length<4||fill[3]>0)?'ok':'ratio '+ratio.toFixed(2)+', fill alpha '+fill[3]"
ANCHOR="getComputedStyle(document.documentElement).getPropertyValue('--anchor-offset')"
# Wait (30s: a cold dev server compiles the article route on the first push) until the watermark heading sits at
# --anchor-offset; then: path|hash|landed|premise.
landed() { ev "const off=parseFloat($ANCHOR);let h;for(let i=0;i<600;i++){h=document.getElementById('watermark-strategy');if(location.pathname==='/writing/watermarks-late-data'&&h&&Math.abs(h.getBoundingClientRect().top-off)<=2)break;await new Promise(r=>setTimeout(r,50))}const top=h?h.getBoundingClientRect().top:NaN;const premise=document.documentElement.scrollHeight-(top+scrollY)>=innerHeight;return location.pathname+'|'+location.hash+'|'+(Math.abs(top-off)<=2)+'|'+premise"; }
heading_hit() { # the wtaermark query, Down to the heading hit (row 2), Enter
  query wtaermark "2 results"
  ab press ArrowDown >/dev/null 2>&1
  ab press Enter >/dev/null 2>&1
}
LANDED="/writing/watermarks-late-data|#watermark-strategy|true|true"

# --- AC-1: empty query (Hick, Miller) ---------------------------------------------------------------------------------------
fresh / 1280 800
open_k
until_status "Recent articles and series" >/dev/null
got="$(ev "const o=$OPTS,l=[...document.querySelectorAll('[data-results] [role=group]')].map(g=>document.getElementById(g.getAttribute('aria-labelledby'))?.textContent);return o.length+'|'+l.join(',')+'|'+o.map(x=>x.querySelector('[data-result-title]').textContent.split(' ')[0]).join(',')+'|'+document.querySelectorAll('[data-results] [role=listbox] [role=presentation][role=option]').length")"
check "AC-1 empty query: 8 options (3 newest Articles, 4 of 5 Series, Switch theme), labels Articles/Series/Actions are not options" "got $got" eq "$got" "8|Articles,Series,Actions|Watermarks,Batch,Idempotent,Data,Papers,Pipelines,Streaming,Switch|0"
ab screenshot "$SHOTS_DIR/results-empty-1280.png" >/dev/null 2>&1

# --- AC-7: the polite status reads each state ---------------------------------------------------------------------------------
st=""
for pair in "pipeline|12 results" "idempotent|1 result" "zxqvjk|No results" "p|Recent articles and series"; do
  query "${pair%%|*}" "${pair#*|}"
  st="$st$(ev "const s=$STATUS;return s.getAttribute('aria-live')+':'+s.textContent")/"
done
check "AC-7 role=status aria-live=polite reads 12 results / 1 result / No results / Recent articles and series" "got $st" eq "$st" "polite:12 results/polite:1 result/polite:No results/polite:Recent articles and series/"

# --- AC-2: `pipeline` caps at 8 fully visible options plus the labels above option 8 ----------------------------------------
query pipeline "12 results"
got="$(ev "const r=document.querySelector('[data-results]'),b=r.getBoundingClientRect(),o=$OPTS;const labels=[...r.querySelectorAll('[role=group]')].map(g=>document.getElementById(g.getAttribute('aria-labelledby'))).filter(x=>x.getBoundingClientRect().top<o[7].getBoundingClientRect().top);const cap=o.slice(0,8).reduce((s,x)=>s+x.offsetHeight,0)+labels.reduce((s,x)=>s+x.offsetHeight,0);const inside=o.slice(0,8).every(x=>{const q=x.getBoundingClientRect();return q.top>=b.top-1&&q.bottom<=b.bottom+1});return o.length+'|'+(r.clientHeight===cap)+'|'+(r.scrollHeight>r.clientHeight)+'|'+inside+'|'+(o[8].getBoundingClientRect().top>=b.bottom-1)")"
check "AC-2 pipeline: 13 options, clientHeight = 8 options + labels above option 8, overflows, options 1-8 inside, option 9 below" "got $got" eq "$got" "13|true|true|true|true"
ab screenshot "$SHOTS_DIR/results-grouped-1280.png" >/dev/null 2>&1

# --- Law of similarity: one row of each group has the same computed type, height, padding and title colour --------------------
got="$(ev "const gs=[...document.querySelectorAll('[data-results] [role=group]')].map(g=>g.querySelector('[role=option]'));const f=x=>{const c=getComputedStyle(x),t=getComputedStyle(x.querySelector('[data-result-title]'));return [t.fontSize,t.lineHeight,x.offsetHeight,c.paddingLeft,c.paddingRight,t.color].join(',')};const s=gs.map(f);return gs.length+'|'+new Set(s).size")"
check "Similarity: the first row of Articles, Headings, Series, Actions share font-size, line-height, height, padding, title colour" "got $got" eq "$got" "4|1"

# --- AC-3: Down twice selects option 3; activedescendant; in view; the plate sits on it ---------------------------------------
ab press ArrowDown >/dev/null 2>&1
ab press ArrowDown >/dev/null 2>&1
got="$(selected)|$(ev "const s=$OPTS[2],r=document.querySelector('[data-results]').getBoundingClientRect(),q=s.getBoundingClientRect();return q.top>=r.top-1&&q.bottom<=r.bottom+1")|$(ev "$PLATE")"
check "AC-3 Down x2: option 3 aria-selected, input aria-activedescendant = its id, in view, plate shown with the row's rect" "got $got" eq "$got" "2|true|true|true|true"
ab screenshot "$SHOTS_DIR/results-selected-1280.png" >/dev/null 2>&1
ev "document.documentElement.dataset.theme='dark';return 'ok'" >/dev/null
ab screenshot "$SHOTS_DIR/results-selected-1280-dark.png" >/dev/null 2>&1
ev "document.documentElement.dataset.theme='light';return 'ok'" >/dev/null
for i in 1 2 3 4 5 6 7 8; do ab press ArrowDown >/dev/null 2>&1; done
got="$(selected)|$(ev "const s=$OPTS[10],r=document.querySelector('[data-results]').getBoundingClientRect(),q=s.getBoundingClientRect();return (q.top>=r.top-1&&q.bottom<=r.bottom+1)+'|'+(document.querySelector('[data-results]').scrollTop>0)")"
check "AC-3 Down to option 11 scrolls it into the box" "got $got" eq "$got" "10|true|true|true"

# --- Edge: clamps; a narrower query resets the selection --------------------------------------------------------------------
for i in 1 2 3 4; do ab press ArrowDown >/dev/null 2>&1; done
got="$(selected)"
query idempotent "1 result"
got="$got/$(selected)"
ab press ArrowUp >/dev/null 2>&1
got="$got/$(selected)"
ab press ArrowDown >/dev/null 2>&1
ab press ArrowDown >/dev/null 2>&1
got="$got/$(selected)"
check "Edge: Down on the last row stays (12), a narrower query resets to row 1, Up on the first stays, Down clamps at the last (1)" "got $got" eq "$got" "12|true/0|true/0|true/1|true"

# --- Edge: IME composition Enter does nothing ---------------------------------------------------------------------------------
query pipeline "12 results"
got="$(ev "const i=document.querySelector('[data-palette-input]');i.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',isComposing:true,bubbles:true,cancelable:true}));await new Promise(r=>setTimeout(r,300));return location.pathname+'|'+document.querySelector('[data-palette-dialog]').open")"
check "Edge: a keydown Enter with isComposing leaves the URL and the open palette alone" "got $got" eq "$got" "/|true"

# --- AC-6: five keystrokes, each input -> list update < 400ms (in-page timestamps) ---------------------------------------------
query "pipeline z" "12 results"
ev "window.__t=[];let t0=null;document.querySelector('[data-palette-input]').addEventListener('input',()=>{t0=performance.now()});const mo=new MutationObserver(()=>{if(t0!==null){__t.push(Math.round(performance.now()-t0));t0=null}});const o={subtree:true,childList:true,characterData:true};mo.observe(document.querySelector('[data-results]'),o);mo.observe($STATUS,o);return 'ok'" >/dev/null
for k in q Backspace q Backspace q; do ab press "$k" >/dev/null 2>&1; ev "for(let i=0;i<40&&__t.length===0;i++)await new Promise(r=>setTimeout(r,25));return 'ok'" >/dev/null; done
got="$(ev "return __t.length+'|'+__t.every(x=>x<400)+'|'+__t.join(',')")"
check "AC-6 five keystrokes: five list updates, each < 400ms" "got $got" eq "${got%|*}" "5|true"

# --- AC-5: a nonsense query; quotes and < render as text ------------------------------------------------------------------------
query zxqvjk "No results"
got="$(ev "const e=document.querySelector('[data-results] [data-empty=search]'),o=$OPTS;return !!e+'|'+e?.querySelector('img')?.offsetWidth+'|'+(e?.querySelector('img')?.getAttribute('src')?.includes('zoom'))+'|'+(e?.querySelector('p').textContent===\`Nothing matches \"zxqvjk\". Try a series name or one word from a title.\`)+'|'+o.length+':'+o[0].textContent+'|'+(e?.compareDocumentPosition(document.querySelector('[data-results] [role=listbox]'))&4?'above':'below')")"
check "AC-5 nonsense: [data-empty=search] with the 120px zoom sticker above the list, the exact line, Actions still listed" "got $got" eq "$got" 'true|120|true|true|1:Switch theme|above'
ab screenshot "$SHOTS_DIR/results-noresult-1280.png" >/dev/null 2>&1
ab fill "[data-palette-input]" '"<qqzz>"' >/dev/null 2>&1
until_status "No results" >/dev/null
got="$(ev "const p=document.querySelector('[data-empty=search] p');return (p.textContent==='Nothing matches \"'+document.querySelector('[data-palette-input]').value+'\". Try a series name or one word from a title.')+'|'+p.children.length")"
check "Edge: a query with quotes and < shows as text in the no-result line (no element created)" "got $got" eq "$got" "true|0"

# --- Edge: the 120-character title truncates; the box never scrolls sideways (1280, 320) ------------------------------------------
query attention "1 result"
got="$(ev "const t=$OPTS[0].querySelector('[data-result-title]'),r=document.querySelector('[data-results]');return (t.scrollWidth>t.clientWidth)+'|'+(r.scrollWidth===r.clientWidth)")"
check "Edge 1280: the 120-character title is truncated, [data-results] scrollWidth = clientWidth" "got $got" eq "$got" "true|true"
ab press Escape >/dev/null 2>&1
until_closed >/dev/null

# --- AC-4 from / (Ctrl+K, no opener: focus stays on the new page), 1280x800 -------------------------------------------------------
open_k
heading_hit
got="$(landed)|$(ev "return document.activeElement.tagName")"
check "AC-4 1280 from /: wtaermark, Down, Enter lands #watermark-strategy at --anchor-offset (premise: one viewport below), focus on BODY" "got $got" eq "$got" "$LANDED|BODY"

# --- AC-4 same article: an in-page jump (pushState with null state from scrollToId), no router push --------------------------------
fresh /writing/watermarks-late-data 1280 800
ev "window.__push=[];const o=history.pushState.bind(history);history.pushState=(s,t,u)=>{__push.push(s===null?'jump':'push');return o(s,t,u)};return 'ok'" >/dev/null
open_k
heading_hit
got="$(landed)|$(ev "return __push.join(',')")"
check "AC-4 1280 same article: lands at --anchor-offset with one in-page jump, no router push" "got $got" eq "$got" "$LANDED|jump"

# --- Edge: a Search click, then the heading hit: focus goes back to the Search control, the page does not move ------------------------
fresh / 1280 800
ab click "[data-rail] [data-search]" >/dev/null 2>&1
until_open >/dev/null
heading_hit
landed >/dev/null
ev "await new Promise(r=>setTimeout(r,400));return 'ok'" >/dev/null
got="$(landed)|$(ev "return document.activeElement.matches('[data-search]')")"
check "Edge: after a Search click and a heading hit, focus is back on [data-search] and the heading still sits at --anchor-offset" "got $got" eq "$got" "$LANDED|true"

# --- Edge: index late or failing: abort, failure status, Enter runs Switch theme; retry by typing with no empty-state flash ---------------
blank 1280 800
ab network route "**/search-index.json" --abort >/dev/null 2>&1
visit /
open_k
until_status "Search did not load. Type to retry." >/dev/null
got="$(ev "const o=$OPTS;return $STATUS.textContent+'|'+o.length+':'+o[0].textContent+'|'+o[0].getAttribute('aria-selected')+'|'+document.querySelectorAll('[data-results] [data-empty]').length")"
check "Edge: index failed: status 'Search did not load. Type to retry.', Actions only, Switch theme selected, no empty state" "got $got" eq "$got" "Search did not load. Type to retry.|1:Switch theme|true|0"
before="$(ev "return document.documentElement.dataset.theme")"
ab press Enter >/dev/null 2>&1
until_closed >/dev/null
got="$(ev "return (document.documentElement.dataset.theme!=='$before')+'|'+document.querySelector('[data-palette-dialog]').open+'|'+location.pathname")"
check "Edge: Enter in the failure state runs Switch theme: theme flipped, palette closed, URL unchanged" "got $got" eq "$got" "true|false|/"
open_k
until_status "Search did not load. Type to retry." >/dev/null
ev "window.__rec=[];const rec=()=>__rec.push([document.querySelector('[data-palette-input]').value,$STATUS.textContent,!!document.querySelector('[data-results] [data-empty]')]);const mo=new MutationObserver(rec);const o={subtree:true,childList:true,characterData:true};mo.observe(document.querySelector('[data-results]'),o);mo.observe($STATUS,o);return 'ok'" >/dev/null
ab network unroute >/dev/null 2>&1
ab fill "[data-palette-input]" pipeline >/dev/null 2>&1
until_status "12 results" >/dev/null
got="$(ev "const premise=__rec.some(r=>r[0]==='pipeline'&&r[1]==='');const flash=__rec.some(r=>r[1]===''&&r[2]);return (premise?'premise':'premise not met')+'|'+flash+'|'+$STATUS.textContent")"
check "Edge: typed while the index loads: no empty state while loading, then 12 results" "got $got" eq "$got" "premise|false|12 results"
ab press Escape >/dev/null 2>&1
until_closed >/dev/null

# --- Reduced motion: the selection still moves, the plate jumps onto it ----------------------------------------------------------
fresh / 1280 800 reduced-motion
open_k
query pipeline "12 results"
ab press ArrowDown >/dev/null 2>&1
ab press ArrowDown >/dev/null 2>&1
got="$(selected)|$(ev "const p=document.querySelector('[data-results] [data-plate]');return getComputedStyle(p).transitionDuration.split(',').every(d=>parseFloat(d)===0)")|$(ev "$PLATE")"
check "Reduced motion: Down x2 selects option 3, the plate has no transition and sits on the row" "got $got" eq "$got" "2|true|true|true|true"

# --- AC-4 at 375x812 from /, then touch: a tap on a row opens it -------------------------------------------------------------
fresh / 375 812
open_k
heading_hit
got="$(landed)"
check "AC-4 375 from /: lands #watermark-strategy at --anchor-offset" "got $got" eq "$got" "$LANDED"
fresh /writing/watermarks-late-data 375 812
open_k
heading_hit
got="$(landed)"
check "AC-4 375 same article: lands #watermark-strategy at --anchor-offset" "got $got" eq "$got" "$LANDED"
ab set device "iPhone 14" >/dev/null 2>&1
visit /
ab tap "[data-top-bar] > div > [data-search]" >/dev/null 2>&1
until_open >/dev/null
query idempotent "1 result"
got="$(ev "return $OPTS.every(o=>o.offsetHeight===44)")"
ab screenshot "$SHOTS_DIR/results-375.png" >/dev/null 2>&1
ab tap "[data-results] [role=option]" >/dev/null 2>&1
got="$got|$(ev "for(let i=0;i<200&&location.pathname!=='/writing/idempotent-loads';i++)await new Promise(r=>setTimeout(r,50));return location.pathname")"
check "Touch 375: rows are 44px, a tap on the Article row opens it" "got $got" eq "$got" "true|/writing/idempotent-loads"

# --- Edge 320: rows 44px, the long title truncates, no sideways scroll ----------------------------------------------------------
fresh / 320 700
open_k
until_status "Recent articles and series" >/dev/null
ab screenshot "$SHOTS_DIR/results-320.png" >/dev/null 2>&1
query attention "1 result"
got="$(ev "const o=$OPTS,t=o[0].querySelector('[data-result-title]'),r=document.querySelector('[data-results]');return o.every(x=>x.offsetHeight===44)+'|'+(t.scrollWidth>t.clientWidth)+'|'+(r.scrollWidth===r.clientWidth)")"
check "Edge 320: rows 44px, the long title truncates, [data-results] scrollWidth = clientWidth" "got $got" eq "$got" "true|true|true"

# --- #207: reopening after a close never regrows the plate from 0px -----------------------------------------------------------
fresh / 1280 800
open_k
query pipeline "12 results"
for _ in 1 2 3 4; do ab press ArrowDown >/dev/null 2>&1; done
ab press Escape >/dev/null 2>&1
until_closed >/dev/null
# Sample the plate every 25ms for 600ms from a Ctrl+K sent in the same call: whenever it shows, it is the row's 44px box on row 1 (y 28), never a growing one.
got="$(ev "const p=document.querySelector('[data-results] [data-plate]');document.dispatchEvent(new KeyboardEvent('keydown',{key:'k',ctrlKey:true,bubbles:true}));const s=[];for(let i=0;i<24;i++){const c=getComputedStyle(p),m=new DOMMatrix(c.transform);s.push([p.hasAttribute('data-shown'),parseFloat(c.height),Math.round(m.m42)]);await new Promise(r=>setTimeout(r,25))}const shown=s.filter(x=>x[0]),bad=shown.filter(x=>x[1]!==44||x[2]!==28);return s.length===24&&shown.length>=1&&!bad.length?'ok':'samples '+s.length+', shown '+shown.length+', mid-grow '+JSON.stringify(bad.slice(0,3))")"
check "#207 reopen: the plate shows only as the 44px box on row 1 (24 samples, at least one shown, none mid-grow)" "got $got" eq "$got" "ok"

# --- #221: reopening with the same empty query starts on row 1, not on the last session's row ---------------------------------
for w in 1280 375; do
  fresh / "$w" 800
  open_k
  ab press ArrowDown >/dev/null 2>&1
  ab press ArrowDown >/dev/null 2>&1
  before="$(selected)"
  ab press Escape >/dev/null 2>&1
  until_closed >/dev/null
  open_k
  got="$before/$(selected)/$(ev "$PLATE")"
  check "#221 at $w: Down x2 (row 3), Esc, reopen: row 1 is selected and the plate sits on it" "got $got" eq "$got" "2|true/0|true/true|true"
done

# --- #210: the selected row is outlined at >= 3:1 against the panel, in both themes (WCAG 1.4.11) ------------------------------
for theme in light dark; do
  fresh / 1280 800
  ev "document.documentElement.dataset.theme='$theme';return 'ok'" >/dev/null # earlier checks flip the stored theme; set it, do not trust it
  open_k
  query pipeline "12 results"
  ab press ArrowDown >/dev/null 2>&1
  got="$(ev "$PLATE_RING")"
  check "#210 $theme: the selected row's outline is >= 3:1 against the panel and the plate has a fill" "got $got" eq "$got" "ok"
  ab screenshot "$SHOTS_DIR/results-selected-$theme.png" >/dev/null 2>&1
done

exit $failed
