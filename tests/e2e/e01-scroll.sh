#!/usr/bin/env bash
# E01 motion provider flow (#115): smooth wheel, reduced motion (on load and switched live), anchors at --anchor-offset,
# sticky, scroll lock with a native data-lenis-prevent box, Tab keeps focus in view, Back restores the position, touch
# stays native, screenshots.
# Needs a running dev server: npm run dev -- -p 3102   (page: /, fixtures injected by eval; window.__motion is dev only)
# Env: BASE_URL (default http://localhost:3102), SHOTS_DIR (default results/e01/shots),
#      NO_PROVIDER=1 runs only the anchor, sticky, focus and Back checks, for a layout without <SmoothScroll /> (the
#      high-risk check: same results with and without the provider).
# No -e: every check prints PASS/FAIL. Scroll positions are sampled inside the page (rAF sampler + event timestamps), so
# agent-browser latency cannot skew them.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3102}"
SHOTS_DIR="${SHOTS_DIR:-results/e01/shots}"
NO_PROVIDER="${NO_PROVIDER:-}"
SESSION="$(agent-browser session id --scope worktree --prefix e01-scroll-$$)"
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
near() { awk -v a="$1" -v b="$2" -v t="$3" 'BEGIN{d=a-b;if(d<0)d=-d;exit !(d<=t)}'; } # near <got> <want> <tolerance>
trap 'ab close >/dev/null 2>&1 || true' EXIT

# --- fixtures: sticky box, anchor link, 3000px spacer, prevent box, Tab start + 20 links, #probe, tail ------------
FIXTURE="
document.getElementById('fx')?.remove();
const fx=document.createElement('div');fx.id='fx';
fx.innerHTML='<div id=\"fx-sticky\" style=\"position:sticky;top:0;height:40px;background:#ffe52f;z-index:5\">sticky fixture</div>'
 +'<a id=\"fx-anchor\" href=\"#probe\" style=\"display:block;height:44px\">to probe</a>'
 +'<div id=\"fx-spacer\" style=\"height:3000px\"></div>'
 +'<div id=\"fx-prevent\" data-lenis-prevent style=\"height:200px;overflow:auto;border:1px solid\"><div style=\"height:1600px;padding:8px\">'+Array.from({length:40},(_,i)=>'data-lenis-prevent box, line '+(i+1)).join('<br>')+'</div></div>'
 +'<button id=\"fx-tab-start\" style=\"margin-top:24px\">tab start</button>'
 +Array.from({length:20},(_,i)=>'<div style=\"margin-top:'+(i?300:24)+'px\"><a class=\"fx-link\" href=\"#fx-l'+i+'\">link '+i+'</a></div>').join('')
 +'<h2 id=\"probe\" style=\"margin-top:600px\">Probe</h2><div style=\"height:1200px\"></div>';
document.body.append(fx);
// One wheel/click stamp listener for the samplers (test code; the provider itself adds no scroll listener).
if(!window.__hooked){window.__hooked=1;
 addEventListener('wheel',()=>{const s=window.__s;if(s){const n=performance.now();if(!s.t0)s.t0=n;s.last=n;s.wheel++}},{capture:true,passive:true});
 addEventListener('touchmove',()=>{const s=window.__s;if(s)s.touch++},{capture:true,passive:true});
 addEventListener('touchend',()=>{const s=window.__s;if(s)s.atEnd=scrollY},{capture:true,passive:true});
 addEventListener('click',()=>{window.__pre=scrollY},{capture:true});}
return 'ok'"
# A per-frame sampler: [time since arm, scrollY, html.lenis-smooth] for <frames> frames.
arm() { # arm <frames>
  ev "const s=window.__s={t0:0,last:0,wheel:0,touch:0,atEnd:-1,y:[]};let n=0;
  (function f(){s.y.push([performance.now(),scrollY,document.documentElement.classList.contains('lenis-smooth')]);if(++n<${1:-90})requestAnimationFrame(f)})();return 'ok'" >/dev/null
}
done_sampling() { ev "await new Promise(r=>{(function w(){window.__s.y.length>=${1:-90}?r():requestAnimationFrame(w)})()});return 'ok'" >/dev/null; }
at() { ev "const s=__s;const p=s.y.find(([t])=>t>=s.t0+$1);return p?Math.round(p[1]):'none'"; } # scrollY at wheel+<ms>
# Time (ms after the last wheel event) of the first frame from which scrollY stays within 2px of <target>.
settled_after() { ev "const s=__s;let k=s.y.length;while(k>0&&Math.abs(s.y[k-1][1]-$1)<=2)k--;return k===s.y.length?'never':Math.round(s.y[k][0]-s.last)"; }
y() { ev "return Math.round(scrollY)"; }
lenis_class() { ev "return document.documentElement.classList.contains('lenis')"; }

visit=0
open_page() { # a new URL each time (a same-URL open is a reload, which restores the old scroll); retry an aborted first load
  visit=$((visit + 1))
  ab open "$BASE_URL/?visit=$visit" >/dev/null 2>&1 || ab open "$BASE_URL/?visit=$visit" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  if [ -z "$NO_PROVIDER" ]; then ab wait --fn "!!window.__motion" >/dev/null 2>&1; fi
  ev "$FIXTURE" >/dev/null
  ev "window.scrollTo(0,0);await new Promise(r=>setTimeout(r,100));return 'ok'" >/dev/null
}
fresh() { # fresh <width> <height> <media...>
  local w="$1" h="$2"
  shift 2
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$w" "$h" >/dev/null 2>&1
  ab set media light "$@" >/dev/null 2>&1
  open_page || { echo "FAIL open $BASE_URL/: navigation failed"; exit 1; }
}
wheel_at() { # wheel_at <x> <y> <dy>
  ab mouse move "$1" "$2" >/dev/null 2>&1
  ab mouse wheel "$3" >/dev/null 2>&1
}
wait_ms() { ev "await new Promise(r=>setTimeout(r,$1));return 'ok'" >/dev/null; }
# Screenshot with the sticky box stuck over the prevent box (scrolled 3 lines) and the first links.
frame_shot() {
  ev "const b=document.getElementById('fx-prevent');b.scrollTop=66;window.scrollTo(0,b.getBoundingClientRect().top+scrollY-120);await new Promise(r=>setTimeout(r,300));return 'ok'" >/dev/null
  ab screenshot "$1" >/dev/null 2>&1
}
# Read #probe's distance from the viewport top and --anchor-offset, as "<top>/<offset>".
probe_top() { ev "return Math.round(document.getElementById('probe').getBoundingClientRect().top)+'/'+parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--anchor-offset'))"; }

# --- shared checks: anchors, Back, sticky, Tab walk (run with and without the provider) ---------------------------
shared_checks() {
  local tag="$1" got pre top
  # AC-7 anchors: a mouse click on a[href="#probe"] puts #probe at --anchor-offset, hash #probe, one history entry.
  open_page
  got="$(ev "return getComputedStyle(document.querySelector('h2')).scrollMarginTop+'/'+getComputedStyle(document.documentElement).getPropertyValue('--anchor-offset').trim()")"
  check "$tag AC-7 headings carry scroll-margin-top: var(--anchor-offset)" "got $got" eq "$got" "24px/24px"
  ev "window.__hist=history.length;return 'ok'" >/dev/null
  ab click "#fx-anchor" >/dev/null 2>&1
  wait_ms 700
  got="$(probe_top)"
  check "$tag AC-7 click lands #probe at --anchor-offset (+-2)" "got top/offset $got" near "${got%%/*}" "${got#*/}" 2
  got="$(ev "return location.hash+'/'+(history.length-__hist)")"
  check "$tag AC-7 URL hash is #probe, one new history entry" "got hash/new entries $got" eq "$got" "#probe/1"
  pre="$(ev "return Math.round(__pre)")"
  # Jakob: Back restores the position from before the anchor click.
  ab back >/dev/null 2>&1
  wait_ms 700
  got="$(ev "return Math.round(scrollY)+'/'+(location.hash||'none')")"
  check "$tag Back restores the scroll position before the anchor click (+-2)" "before $pre, got scrollY/hash $got" near "${got%%/*}" "$pre" 2
  check "$tag Back drops the hash" "got $got" eq "${got#*/}" none
  ab forward >/dev/null 2>&1
  wait_ms 700
  got="$(probe_top)"
  check "$tag Forward returns to #probe" "got top/offset $got" near "${got%%/*}" "${got#*/}" 2

  # AC-8 sticky: after a 1500px wheel the sticky box sits at the top; no ancestor carries a transform.
  open_page
  wheel_at 640 400 1500
  wait_ms 800
  got="$(ev "return Math.round(scrollY)+'/'+Math.round(document.getElementById('fx-sticky').getBoundingClientRect().top)")"
  check "$tag AC-8 sticky box reads rect.top 0 after a 1500px scroll" "got scrollY/top $got" eq "$got" "1500/0"
  got="$(ev "let e=document.getElementById('fx-sticky').parentElement,b=[];for(;e;e=e.parentElement){const t=getComputedStyle(e).transform;if(t!=='none')b.push(e.tagName)}return b.join(',')||'none'")"
  check "$tag AC-8 no transform on any ancestor of page content" "got $got" eq "$got" none

  # AC-10 focus: Tab through 20 links below the fold; each focused link is inside the viewport.
  open_page
  ev "document.getElementById('fx-tab-start').focus({preventScroll:true});return 'ok'" >/dev/null
  local out=() i
  for i in $(seq 0 19); do
    ab press Tab >/dev/null 2>&1
    out+=("$(ev "await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));const a=document.activeElement,r=a.getBoundingClientRect();return (a.classList.contains('fx-link')?a.textContent:'other:'+a.tagName)+'@'+Math.round(r.top)+':'+Math.round(r.bottom)+(r.top>=0&&r.bottom<=innerHeight?':in':':OUT')")")
  done
  got="$(printf '%s\n' "${out[@]}" | grep -vc ':in$')"
  check "$tag AC-10 Tab walk: all 20 focused links inside the viewport" "outside or wrong: $(printf '%s ' "${out[@]}" | tr ' ' '\n' | grep -v ':in$' | tr '\n' ' ')" eq "$got" 0
  got="$(printf '%s\n' "${out[@]}" | head -1)/$(printf '%s\n' "${out[@]}" | tail -1)"
  check "$tag AC-10 Tab walk went link 0 to link 19" "got $got" eq "$(printf '%s' "$got" | sed -E 's/@[^/]*//g')" "link 0/link 19"
}

if [ -n "$NO_PROVIDER" ]; then
  fresh 1280 800
  check "no provider: html has no lenis class" "" eq "$(lenis_class)" false
  shared_checks "[no provider]"
  [ "$failed" -eq 0 ] && echo "ALL PASS" || echo "SOME FAILED"
  exit "$failed"
fi

# --- AC-5 smooth wheel ----------------------------------------------------------------------------------------------
fresh 1280 800
check "AC-5 html has class lenis" "" eq "$(lenis_class)" true
got="$(ev "return typeof __motion.getLenis()?.raf")"
check "AC-5 one Lenis instance is published" "got $got" eq "$got" function
arm 60
wheel_at 640 400 600
done_sampling 60
got="$(at 50)"
check "AC-5 wheel 600: scrollY at +50ms is mid-flight (1..599)" "got $got" ge "$got" 1
check "AC-5 wheel 600: scrollY at +50ms is mid-flight (1..599) upper" "got $got" le "$got" 599
got="$(y)"
check "AC-5 wheel 600 settles at 600 (+-2)" "got $got" near "$got" 600 2
got="$(settled_after 600)"
check "AC-5 Doherty: settled within 400ms of the last wheel event" "got ${got}ms" le "$got" 400
got="$(ev "return __s.y.some(p=>p[2])")"
check "AC-5 html.lenis-smooth while the wheel animates" "got $got" eq "$got" true

# E01-REQ-48: GSAP defaults to the site curve (the one built from EASE) and the 400ms reflow duration.
ev "window.__mm=[];window.__undo=__motion.whenScrollMotion(({gsap,reduced})=>{__mm.push(reduced);window.__gsap=gsap});await new Promise(r=>setTimeout(r,50));return 'ok'" >/dev/null
got="$(ev "const g=__gsap,d=g.defaults();return (d.ease===g.parseEase('site'))+'/'+d.duration")"
check "REQ-48 gsap default ease is site, duration 0.4s" "got $got" eq "$got" "true/0.4"
# cubic-bezier(.23, 1, .32, 1) at t=0.5 is 0.9660 (Motion's cubicBezier, the same curve CSS --ease uses).
got="$(ev "return __gsap.parseEase('site')(0.5).toFixed(4)")"
check "REQ-48 site(0.5) is the DESIGN.md curve's 0.9660 (+-0.001)" "got $got" near "$got" 0.9660 0.001
got="$(ev "return __mm.join(',')")"
check "whenScrollMotion: no-preference branch ran with reduced=false" "got $got" eq "$got" false

# --- AC-9 native inner scroll and the lock --------------------------------------------------------------------------
ev "const b=document.getElementById('fx-prevent');window.scrollTo(0,b.getBoundingClientRect().top+scrollY-200);await new Promise(r=>setTimeout(r,200));return 'ok'" >/dev/null
box="$(ev "const r=document.getElementById('fx-prevent').getBoundingClientRect();return Math.round(r.left+r.width/2)+' '+Math.round(r.top+r.height/2)")"
y0="$(y)"
wheel_at ${box% *} ${box#* } 300
wait_ms 600
got="$(ev "return Math.round(document.getElementById('fx-prevent').scrollTop)+'/'+Math.round(scrollY)")"
check "AC-9 wheel over a data-lenis-prevent box scrolls the box" "got box/page $got" ge "${got%%/*}" 100
check "AC-9 window.scrollY unchanged" "before $y0, got box/page $got" eq "${got#*/}" "$y0"

ev "__motion.lockScroll();__motion.lockScroll();__motion.unlockScroll();document.getElementById('fx-prevent').scrollTop=0;return 'ok'" >/dev/null
got="$(ev "return document.documentElement.classList.contains('lenis-stopped')")"
check "lock: two locks, one unlock keeps Lenis stopped" "got $got" eq "$got" true
wheel_at 640 120 600
wait_ms 600
check "lock: a wheel on the page does not scroll it" "before $y0, got $(y)" eq "$(y)" "$y0"
wheel_at ${box% *} ${box#* } 300
wait_ms 600
got="$(ev "return Math.round(document.getElementById('fx-prevent').scrollTop)+'/'+Math.round(scrollY)")"
check "lock: the data-lenis-prevent box still scrolls natively" "got box/page $got" ge "${got%%/*}" 100
check "lock: page still unmoved after the box scroll" "got box/page $got" eq "${got#*/}" "$y0"
ev "__motion.unlockScroll();__motion.unlockScroll();return 'ok'" >/dev/null
check "lock: the last unlock starts Lenis (extra unlock ignored)" "" eq "$(ev "return document.documentElement.classList.contains('lenis-stopped')")" false
wheel_at 640 120 300
wait_ms 600
got="$(y)"
check "lock released: the wheel scrolls again" "before $y0, got $got" near "$got" "$((y0 + 300))" 2

# --- #147 scrollToId right after a layout change: Lenis's cached limit is stale for ~250ms, so the jump must resize first.
# The block with the target is inserted and scrollToId runs in the same task (no frame, no resize observer in between).
open_page
got="$(ev "
document.getElementById('fx147')?.remove();
const b=document.createElement('div');b.id='fx147';
b.innerHTML='<div style=\"height:30000px\"></div><h2 id=\"probe147\">Probe 147</h2><div style=\"height:2000px\"></div>';
document.body.prepend(b);
__motion.scrollToId('probe147');
await new Promise(r=>setTimeout(r,1300));
return Math.round(document.getElementById('probe147').getBoundingClientRect().top)+'/'+parseFloat(getComputedStyle(document.documentElement).getPropertyValue('--anchor-offset'))")"
check "#147 scrollToId in the same task as a layout change lands at --anchor-offset (+-2)" "got top/offset $got" near "${got%%/*}" "${got#*/}" 2
ab screenshot "$SHOTS_DIR/scroll-147-1280.png" >/dev/null 2>&1

# --- #142 a scroll lock moves nothing sideways. Needs classic scrollbars (headless hides them by default), so it runs in
# its own session with AGENT_BROWSER_HIDE_SCROLLBARS=false; the check first proves a scrollbar is there.
gutter_checks() { # gutter_checks <tag> <media...>
  local tag="$1" keep="$SESSION" got
  shift
  SESSION="$keep-gutter"
  AGENT_BROWSER_HIDE_SCROLLBARS=false fresh 1280 800 "$@"
  ev "const c=document.createElement('div');c.id='fx-center';c.style.cssText='width:400px;margin:0 auto;height:10px';document.getElementById('fx').prepend(c);const r=document.createElement('div');r.id='fx-right';r.style.cssText='width:100px;margin-left:auto;height:10px';c.after(r);return 'ok'" >/dev/null
  got="$(ev "return innerWidth-document.documentElement.clientWidth")"
  check "$tag #142 the page has a classic scrollbar (the check is not vacuous)" "scrollbar width $got" ge "$got" 8
  got="$(ev "const m=()=>[document.getElementById('fx-center').getBoundingClientRect().left,document.getElementById('fx-right').getBoundingClientRect().right,document.getElementById('fx-anchor').getBoundingClientRect().left].map(v=>Math.round(v*10)/10).join('/');
   const a=m();__motion.lockScroll();await new Promise(r=>setTimeout(r,200));const b=m();__motion.unlockScroll();await new Promise(r=>setTimeout(r,200));return [a,b,m()].join('|')")"
  check "$tag #142 centred, right-aligned and left-aligned content sit at the same x before and during lockScroll() (layout width, not clientWidth: an empty gutter reads as 0)" "got before|locked|after $got" eq "$(echo "$got" | cut -d'|' -f1)" "$(echo "$got" | cut -d'|' -f2)"
  check "$tag #142 ... and after unlockScroll()" "got $got" eq "$(echo "$got" | cut -d'|' -f1)" "$(echo "$got" | cut -d'|' -f3)"
  ab close >/dev/null 2>&1
  SESSION="$keep"
}
gutter_checks "[provider]"
gutter_checks "[reduced]" reduced-motion

# --- screenshot: desktop, scrolled, sticky box visible ----------------------------------------------------------------
frame_shot "$SHOTS_DIR/scroll-1280.png"

# --- shared checks with the provider ----------------------------------------------------------------------------------
shared_checks "[provider]"

# --- AC-6 / E01-REQ-44: reduced motion switched live, then on load ----------------------------------------------------
open_page
ev "window.__mm=[];window.__undo=__motion.whenScrollMotion(({reduced})=>{__mm.push(reduced)});await new Promise(r=>setTimeout(r,50));return 'ok'" >/dev/null
ab set media light reduced-motion >/dev/null 2>&1
wait_ms 300
got="$(ev "return document.documentElement.classList.contains('lenis')+'/'+(__motion.getLenis()===null)+'/'+__mm.join(',')")"
check "REQ-44 live switch to reduce: Lenis destroyed, setup re-run with reduced=true" "got lenis-class/no-lenis/runs $got" eq "$got" "false/true/false,true"
ab set media light >/dev/null 2>&1
wait_ms 300
got="$(ev "return document.documentElement.classList.contains('lenis')+'/'+(__motion.getLenis()!==null)+'/'+__mm.join(',')")"
check "REQ-44 live switch back: Lenis created again, setup re-run with reduced=false" "got $got" eq "$got" "true/true/false,true,false"

fresh 1280 800 reduced-motion
check "AC-6 reduced motion: no html.lenis" "" eq "$(lenis_class)" false
check "AC-6 reduced motion: no Lenis instance" "" eq "$(ev "return __motion.getLenis()===null")" true
arm 40
wheel_at 640 400 600
done_sampling 40
got="$(ev "return __s.y.filter(p=>p[0]>__s.t0&&p[1]>0).map(p=>Math.round(p[1])).slice(0,3).join(',')")"
check "AC-6 reduced motion: wheel 600 lands at once (first moved frame is 600)" "first moved frames $got" eq "${got%%,*}" 600
# A ScrollTrigger tween below the fold shows its end state at once under reduce (setup uses gsap.set, no tween).
got="$(ev "
const el=document.createElement('div');el.id='fx-rise';el.textContent='rise';document.getElementById('fx-spacer').append(el);
window.__mm=[];__motion.whenScrollMotion(({gsap,ScrollTrigger,reduced})=>{__mm.push(reduced);
 if(reduced){gsap.set(el,{opacity:1,y:0});return}
 gsap.fromTo(el,{opacity:0,y:24},{opacity:1,y:0,scrollTrigger:{trigger:el,start:'top 90%'}})});
await new Promise(r=>setTimeout(r,100));
const s=getComputedStyle(el);return __mm.join(',')+'/'+s.opacity+'/'+s.transform")"
check "AC-6 reduced motion: test ScrollTrigger animation reads its end state" "got runs/opacity/transform $got" eq "$got" "true/1/matrix(1, 0, 0, 1, 0, 0)"
ev "__motion.lockScroll();return 'ok'" >/dev/null
check "lock without Lenis: html overflow hidden" "" eq "$(ev "return document.documentElement.style.overflow")" hidden
ev "__motion.unlockScroll();return 'ok'" >/dev/null
check "unlock without Lenis: html overflow restored" "" eq "$(ev "return document.documentElement.style.overflow||'empty'")" empty
shared_checks "[reduced]"

# --- AC-11 touch: native swipe on a phone, no lenis-smooth, scroll follows the finger --------------------------------
ab open about:blank >/dev/null 2>&1
ab set media light >/dev/null 2>&1
ab set device "iPhone 15" >/dev/null 2>&1
open_page
check "AC-11 phone: Lenis runs (wheel smoothing only)" "" eq "$(lenis_class)" true
arm 120
ab swipe up 400 >/dev/null 2>&1
done_sampling 120
got="$(ev "return __s.touch+'/'+__s.wheel")"
check "AC-11 the gesture was touch (touchmove events, no wheel)" "got touchmoves/wheels $got" ge "${got%%/*}" 1
check "AC-11 no wheel events in the swipe" "got touchmoves/wheels $got" eq "${got#*/}" 0
got="$(ev "return __s.y.some(p=>p[2])")"
check "AC-11 no html.lenis-smooth during the swipe" "got $got" eq "$got" false
got="$(ev "return Math.round(__s.atEnd)+'/'+Math.round(scrollY)")"
check "AC-11 scroll follows the finger: page already moved when the finger lifts" "got scrollY at touchend/final $got" ge "${got%%/*}" 100
check "AC-11 the swipe scrolled the page natively" "got scrollY at touchend/final $got" ge "${got#*/}" 300
frame_shot "$SHOTS_DIR/scroll-375.png"
got="$(ev "return document.documentElement.scrollWidth<=window.innerWidth")"
check "phone: no horizontal scroll" "got $got" eq "$got" true

[ "$failed" -eq 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit "$failed"
