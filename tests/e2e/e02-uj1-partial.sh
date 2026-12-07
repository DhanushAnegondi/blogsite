#!/usr/bin/env bash
# E02 UJ-1 "Evaluate from a link", steps 1-6 (#57 AC-7, OKR-3; EXPERIENCE#uj-1 as restyled, no drop cap), run once in each
# of four modes: mouse (1440), keyboard only (1440: Tab, Shift+Tab, Enter, Esc, PageDown), touch (iPhone 14: 390 wide,
# hover:none, the CLI's narrowest touch device) and reduced motion (1440, mouse).
#   1 LCP is text, never the cover. 2 breadcrumbs (last crumb aria-current=page); "In this post" beside the column at 1440,
#   the dock under 1280. 3 scrolling fills the progress bar and moves the "In this post" mark (1440). 4 a concept card opens
#   and closes. 5 an inspect block opens and closes. 6 the source list, then the QSL end card with "Ur Sig N MIN" (N = the
#   header's min read). Checks are lifted from e02-article.sh (LCP), e02-breadcrumbs.sh, e02-toc.sh (mark oracle),
#   e02-progress.sh (fill vs scroll fraction), e02-concept.sh, e02-inspect.sh and e02-endcard.sh.
# Needs a PRODUCTION server on the fixtures:
#   CONTENT_DIR=tests/fixtures/content npm run build && CONTENT_DIR=tests/fixtures/content npx next start -p 3102
# Env: BASE_URL (default http://localhost:3102), SHOTS_DIR (default results/e02/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3102}"
SHOTS_DIR="${SHOTS_DIR:-results/e02/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e02-uj1-$$)"
ARTICLE=/writing/uj1-fixture
TERM='button[data-concept="watermark"]'
TERM2='button[data-concept="backpressure"]'
CARD='[data-concept-card]'
SUMMARY='details[data-inspect] > summary'
ENDCARD='section[aria-label="End of article"]'
failed=0
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
waitfn() { timeout "${2:-8}" agent-browser --session "$SESSION" wait --fn "$1" >/dev/null 2>&1; }
# Page-side helpers before every script: the toc mark and its oracle (e02-toc.sh), the progress fill (e02-progress.sh).
read -r -d '' PRE <<'JS'
const C = () => document.querySelector('[data-concept-card]');
const vis = (e) => !!e && e.getClientRects().length > 0 && getComputedStyle(e).visibility !== 'hidden';
const toc = document.querySelector('nav[aria-label="In this post"]:not([data-dock-list])');
const links = toc ? [...toc.querySelectorAll('a')] : [];
const heads = links.map((a) => document.getElementById(a.dataset.id));
const marked = () => links.findIndex((a) => a.hasAttribute('aria-current'));
const expected = () => {
  let e = -1;
  heads.forEach((h, i) => { if (h.getBoundingClientRect().top <= innerHeight * 0.25 + 0.5) e = i; });
  if (scrollY >= document.documentElement.scrollHeight - innerHeight - 1) e = heads.length - 1;
  return e;
};
const fill = document.querySelector('[data-progress-bar]');
const body = document.querySelector('[data-article-body]');
const scale = () => { const m = getComputedStyle(fill).transform; return m === 'none' ? 1 : parseFloat(m.slice(m.indexOf('(') + 1)); };
const want = () => { const t = body.getBoundingClientRect().top + scrollY; return Math.min(1, Math.max(0, (scrollY - t) / (body.getBoundingClientRect().height - innerHeight))); };
const tracks = () => Math.abs(scale() - want()) <= 0.02;
JS
ev() { { printf '(async () => {\n%s\n' "$PRE"; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
# a wait on a condition that may use the helpers
waitjs() { waitfn "(()=>{ $(printf '%s' "$PRE" | tr '\n' ' ') return ($1) })()" "${2:-8}"; }
eq() { [ "$1" = "$2" ]; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <mode>: a new page load in that mode, waiting until the islands have hydrated
  ab open about:blank >/dev/null 2>&1
  case "$1" in
    touch) ab set device "iPhone 14" >/dev/null 2>&1 ;; # `set viewport` after it would drop the touch emulation
    *) ab set viewport 1440 900 >/dev/null 2>&1 ;;
  esac
  if [ "$1" = reduced ]; then ab set media light reduced-motion >/dev/null 2>&1; else ab set media light >/dev/null 2>&1; fi
  ab open "$BASE_URL$ARTICLE" >/dev/null 2>&1 || ab open "$BASE_URL$ARTICLE" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  # React puts __reactProps$ on a node it has hydrated (e02-concept.sh); the inspect island sets aria-expanded (e02-inspect.sh).
  waitfn "(()=>{const e=document.querySelector('$TERM');return !!e&&Object.keys(e).some((k)=>k.startsWith('__reactProps\$'))&&!!document.querySelector('$SUMMARY')?.hasAttribute('aria-expanded')&&!!document.querySelector('[data-progress-bar]')})()" 20
}
# one reader scroll gesture in the mode's own input
gesture() {
  case "$1" in
    keyboard) ab press PageDown >/dev/null 2>&1 ;;
    touch) ab scroll down 500 >/dev/null 2>&1 ;;
    *) ab mouse move 720 450 >/dev/null 2>&1; ab mouse wheel 500 >/dev/null 2>&1 ;;
  esac
}
scroll_until() { # scroll_until <mode> <condition>: gestures until the condition holds or the page ends
  for _ in $(seq 1 40); do
    waitjs "$2" 2 && return 0
    gesture "$1"
    [ "$(ev "return scrollY >= document.documentElement.scrollHeight - innerHeight - 1")" = true ] && { waitjs "$2" 4; return; }
  done
  return 1
}
focus_by() { # focus_by <key> <selector>: Tab or Shift+Tab until the selector has focus
  for _ in $(seq 1 80); do
    ab press "$1" >/dev/null 2>&1
    [ "$(ev "return !!document.activeElement&&document.activeElement.matches('$2')")" = true ] && return 0
  done
  return 1
}
place() { # place <selector> <y>: the element's top at y px (positions the term for the pointer; not a reader step)
  ab eval "(()=>{const e=document.querySelector('$1');window.scrollTo(0,scrollY+e.getBoundingClientRect().top-$2)})()" >/dev/null 2>&1
  waitfn "Math.abs(document.querySelector('$1').getBoundingClientRect().top-$2)<=2" 10
}
center() { ev "const r=document.querySelector('$1').getBoundingClientRect();return Math.round(r.left+r.width/2)+' '+Math.round(r.top+r.height/2)"; }
card() { ev "const c=C();if(!c)return 'none';const s=c.querySelector('[data-concept-summary]');return c.querySelector('[data-concept-term]').textContent+'|'+(Math.round(s.getBoundingClientRect().height)<=66)+'|'+document.querySelector('$1').getAttribute('aria-expanded')"; }
inspect_state() { ev "const s=document.querySelector('$SUMMARY');return s.parentElement.open+'|'+s.getAttribute('aria-expanded')"; }
inspect_is() { waitfn "(()=>{const s=document.querySelector('$SUMMARY');return s.parentElement.open===$1&&s.getAttribute('aria-expanded')==='$1'})()"; }

# --- preflight --------------------------------------------------------------------------------------------------------
code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL$ARTICLE")"
if [ "$code" != 200 ]; then echo "FAIL preflight: $BASE_URL$ARTICLE answers $code. Build and start on CONTENT_DIR=tests/fixtures/content (header of this file)."; exit 1; fi
echo "PASS preflight: $BASE_URL$ARTICLE answers 200"

for mode in mouse keyboard touch reduced; do
  m="[$mode]"
  fresh "$mode"
  wide=true
  [ "$mode" = touch ] && wide=false

  # --- 1: LCP is text (read before any input: input ends LCP observation) ----------------------------------------------
  lcp="$(ev "const out=[];const o=new PerformanceObserver((l)=>out.push(...l.getEntries()));o.observe({type:'largest-contentful-paint',buffered:true});await new Promise((r)=>setTimeout(r,150));out.push(...o.takeRecords());o.disconnect();const el=out.length?out[out.length-1].element:null;if(!el)return 'none';return el.closest('[aria-label^=\"Cover for\"]')||/^(img|svg|image|video)$/i.test(el.tagName)?'cover':'text:'+el.tagName.toLowerCase()")"
  check "$m 1 LCP is text, never the cover" "got $lcp" eq "${lcp%%:*}" text

  # --- 2: breadcrumbs; "In this post" beside the column at 1440, the dock on the phone -----------------------------------
  got="$(ev "const n=document.querySelector('nav[aria-label=Breadcrumb]');const d=document.querySelector('[data-dock]');return [vis(n)?[...n.querySelectorAll('a')].map((a)=>a.getAttribute('aria-current')).join(','):'hidden',vis(toc)&&links.length>0&&(toc.getBoundingClientRect().left>=body.getBoundingClientRect().right||toc.getBoundingClientRect().right<=body.getBoundingClientRect().left),vis(d)].join('|')")"
  if [ "$wide" = true ]; then want2=",,page|true|false"; else want2=",,page|false|true"; fi
  check "$m 2 breadcrumbs (last crumb current) | In this post beside the column | dock" "got $got" eq "$got" "$want2"

  # --- 3: scroll; the bar fills with the scroll and the mark moves to the section in view --------------------------------
  check "$m 3 at the top the bar is empty" "got $(ev "return scale().toFixed(3)")" eq "$(ev "return scale()<=0.02&&tracks()")" true
  m0="$(ev "return marked()")"
  if [ "$wide" = true ]; then
    scroll_until "$mode" "marked()>$m0&&marked()===expected()&&scale()>0.05&&tracks()"
    check "$m 3 scrolled: the mark moved past item $m0 to the section in view, the bar tracks the scroll" "got $(ev "return 'mark='+marked()+' want='+expected()+' scale='+scale().toFixed(3)+' want='+want().toFixed(3)")" \
      eq "$(ev "return marked()>$m0&&marked()===expected()&&scale()>0.05&&tracks()")" true
  else
    scroll_until "$mode" "scale()>0.2&&tracks()"
    check "$m 3 scrolled: the bar fills and tracks the scroll" "got $(ev "return scale().toFixed(3)+' want='+want().toFixed(3)")" eq "$(ev "return scale()>0.2&&tracks()")" true
  fi

  # --- 4: a concept card opens and closes ---------------------------------------------------------------------------------
  case "$mode" in
    keyboard)
      focus_by Tab "$TERM"
      waitfn "!!document.querySelector('$CARD')"
      check "$m 4 Tab to the term opens its card, pinned: term | summary within 3 lines | aria-expanded" "got $(card "$TERM")" eq "$(card "$TERM")" "Watermark|true|true"
      ab screenshot "$SHOTS_DIR/uj1-$mode-concept.png" >/dev/null 2>&1
      ab press Escape >/dev/null 2>&1
      waitfn "!document.querySelector('$CARD')"
      check "$m 4 Esc closes it, focus stays on the term" "" eq "$(ev "return !C()&&document.activeElement===document.querySelector('$TERM')")" true
      ab press Tab >/dev/null 2>&1
      waitfn "!!document.querySelector('$CARD')"
      check "$m 4 Tab to the next term opens its card" "got $(card "$TERM2")" eq "$(card "$TERM2")" "Backpressure|true|true"
      ab press Tab >/dev/null 2>&1
      waitfn "!document.querySelector('$CARD')"
      check "$m 4 Tab on past the term (focus leaves it) closes the card" "focus on $(ev "return document.activeElement.tagName+' '+document.activeElement.textContent.slice(0,30)"), card=$(card "$TERM2")" eq "$(ev "return !C()")" true
      ;;
    touch)
      place "$TERM" 400
      ab tap "$TERM" >/dev/null 2>&1
      waitfn "!!document.querySelector('$CARD')"
      check "$m 4 a tap on the term opens its card, pinned: term | summary within 3 lines | aria-expanded" "got $(card "$TERM")" eq "$(card "$TERM")" "Watermark|true|true"
      ab screenshot "$SHOTS_DIR/uj1-$mode-concept.png" >/dev/null 2>&1
      ab tap "#late-data" >/dev/null 2>&1
      waitfn "!document.querySelector('$CARD')"
      check "$m 4 a tap on body text closes it" "" eq "$(ev "return !C()")" true
      ;;
    *)
      place "$TERM" 300
      read -r x y <<<"$(center "$TERM")"
      ab mouse move "$x" "$y" >/dev/null 2>&1
      waitfn "!!document.querySelector('$CARD')"
      check "$m 4 hovering the term opens its card: term | summary within 3 lines | aria-expanded (hover is no pin)" "got $(card "$TERM")" eq "$(card "$TERM")" "Watermark|true|false"
      [ "$mode" = reduced ] && check "$m 4 reduced motion: no running animation while the card opens" "got $(ev "return document.getAnimations().length")" eq "$(ev "return document.getAnimations().length")" 0
      ab screenshot "$SHOTS_DIR/uj1-$mode-concept.png" >/dev/null 2>&1
      ab mouse move 20 20 >/dev/null 2>&1
      waitfn "!document.querySelector('$CARD')"
      check "$m 4 the pointer moves on: the card closes" "" eq "$(ev "return !C()")" true
      ;;
  esac

  # --- 5: an inspect block opens and closes -------------------------------------------------------------------------------
  check "$m 5 the inspect block starts closed" "got $(inspect_state)" eq "$(inspect_state)" "false|false"
  case "$mode" in
    keyboard) # the block sits above the concept terms: Shift+Tab back to it, Enter twice
      focus_by Shift+Tab "$SUMMARY"
      ab press Enter >/dev/null 2>&1; inspect_is true
      check "$m 5 Enter opens it" "got $(inspect_state)" eq "$(inspect_state)" "true|true"
      ab press Enter >/dev/null 2>&1; inspect_is false
      ;;
    touch)
      ab tap "$SUMMARY" >/dev/null 2>&1; inspect_is true
      check "$m 5 a tap opens it" "got $(inspect_state)" eq "$(inspect_state)" "true|true"
      ab tap "$SUMMARY" >/dev/null 2>&1; inspect_is false
      ;;
    *)
      ab click "$SUMMARY" >/dev/null 2>&1; inspect_is true
      check "$m 5 a click opens it" "got $(inspect_state)" eq "$(inspect_state)" "true|true"
      ab click "$SUMMARY" >/dev/null 2>&1; inspect_is false
      ;;
  esac
  check "$m 5 the same input closes it" "got $(inspect_state)" eq "$(inspect_state)" "false|false"

  # --- 6: the source list, then the end card ------------------------------------------------------------------------------
  if [ "$mode" = keyboard ]; then
    focus_by Tab "$ENDCARD a"
  else
    scroll_until "$mode" "(()=>{const c=document.querySelector('$ENDCARD');return !!c&&c.getBoundingClientRect().top<innerHeight/2})()"
  fi
  read -r -d '' END <<JS
const card = document.querySelector('$ENDCARD');
const sources = document.querySelector('section[aria-label="Sources"]');
if (!card || !sources) return 'card=' + !!card + ';sources=' + !!sources;
const cap = card.querySelector('figcaption').textContent;
const minRead = ([...document.querySelectorAll('header p')].map((p) => p.textContent.match(/(\d+) min read/)).find(Boolean) || [])[1];
const r = card.getBoundingClientRect();
return ['sourcesFirst=' + !!(sources.compareDocumentPosition(card) & Node.DOCUMENT_POSITION_FOLLOWING), 'inView=' + (r.top < innerHeight && r.bottom > 0),
  'sig=' + ((cap.match(/Ur Sig (\d+) MIN/) || [])[1] === minRead && Number(minRead) >= 1)].join(';');
JS
  got="$(printf '%s' "$END" | ev)"
  check "$m 6 the source list comes first, then the end card is reached with Ur Sig <min read> MIN" "got $got" eq "$got" "sourcesFirst=true;inView=true;sig=true"
  [ "$mode" = keyboard ] && check "$m 6 Tab lands on Next read in the end card" "got $(ev "return document.activeElement.textContent.slice(0,20)")" eq "$(ev "return document.activeElement.textContent.startsWith('Next read')")" true
  ab screenshot "$SHOTS_DIR/uj1-$mode-end.png" >/dev/null 2>&1
done

if [ "$failed" = 0 ]; then echo "ALL PASS (UJ-1 steps 1-6, four modes)"; else echo "SOME FAILED"; fi
exit "$failed"
