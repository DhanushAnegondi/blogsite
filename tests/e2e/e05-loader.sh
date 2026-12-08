#!/usr/bin/env bash
# E05 route loader flow (#38): the sticker loader shows only when a navigation passes 300ms, holds 180ms, exits in
# 150ms, covers the content area (never the rail, under the top bar), and under reduced motion is one static sticker
# plus "Loading {route title}". Times come from a MutationObserver in the page (performance.now, from the click).
# Slow navigations are real routes under Chrome network emulation (latency over CDP), with the route's prefetch
# blocked first so the click has to fetch. /lab/loader/<ms> (answers after <ms>) times the 320ms-ready case.
# Needs a production server with the harness route on: npm run build && ENABLE_E2E_ROUTES=1 npx next start -p 3101
# (dev mode compiles on first hit, so its timings mean nothing).
# Env: BASE_URL (default http://localhost:3101), SHOTS_DIR (default results/e05/shots).
# No -e: every check prints PASS/FAIL. Waits are on conditions, never fixed ms.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e05/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e05-loader-$$)"
failed=0
throttle_pid=""

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { ab eval "$1" 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
num_in() { awk -v v="${1:-x}" -v lo="$2" -v hi="$3" 'BEGIN{exit !(v+0>=lo && v+0<=hi && v!="x")}'; }
tmp="$(mktemp -d)"
throttle_off() {
  [ -n "$throttle_pid" ] && kill "$throttle_pid" >/dev/null 2>&1
  throttle_pid=""
}
cleanup() {
  throttle_off
  ab close >/dev/null 2>&1 || true
  rm -rf "$tmp"
}
trap cleanup EXIT

# Network emulation lasts as long as this CDP session: throttle_off (kill) ends it.
cat >"$tmp/throttle.mjs" <<'EOF'
const [ws, base, latency] = process.argv.slice(2);
const sock = new WebSocket(ws);
let id = 0;
const pending = new Map();
const send = (method, params = {}, sessionId) =>
  new Promise((res, rej) => {
    pending.set(++id, { res, rej });
    sock.send(JSON.stringify({ id, method, params, sessionId }));
  });
sock.onmessage = (m) => {
  const d = JSON.parse(m.data);
  const p = pending.get(d.id);
  if (!p) return;
  pending.delete(d.id);
  d.error ? p.rej(new Error(d.error.message)) : p.res(d.result);
};
sock.onopen = async () => {
  const { targetInfos } = await send('Target.getTargets');
  const page = targetInfos.find((t) => t.type === 'page' && t.url.startsWith(base));
  const { sessionId } = await send('Target.attachToTarget', { targetId: page.targetId, flatten: true });
  await send('Network.enable', {}, sessionId);
  await send('Network.emulateNetworkConditions', { offline: false, latency: Number(latency), downloadThroughput: -1, uploadThroughput: -1 }, sessionId);
  console.log('THROTTLED');
};
setTimeout(() => process.exit(0), 120_000);
EOF
throttle_on() { # throttle_on <latency ms>
  : >"$tmp/throttle.log"
  node "$tmp/throttle.mjs" "$(ab get cdp-url 2>/dev/null | tr -d '\r')" "$BASE_URL" "$1" >"$tmp/throttle.log" 2>&1 &
  throttle_pid=$!
  for _ in $(seq 1 300); do grep -q THROTTLED "$tmp/throttle.log" && return 0; ab wait --fn 'true' >/dev/null 2>&1; done
  return 1
}

# The page-side recorder: click time, loader inserted / exiting / removed (with its box, the rail's and the top
# bar's), and route commits (the pathname changing). Soft navigations keep `window`, so one arm covers every click
# until the next full load. The recorder hears a click a few microseconds after the loader's own listener.
ARM='(()=>{const l=(window.__rl={clicks:[],ins:[],exits:[],outs:[],ready:[],box:null,rail:null,bar:null});
window.addEventListener("click",()=>l.clicks.push(performance.now()),true);
const isL=(n)=>n.nodeType===1&&n.matches("[data-route-loader]");const b=(e)=>e?JSON.parse(JSON.stringify(e.getBoundingClientRect())):null;
let path=location.pathname;
new MutationObserver((ms)=>{const t=performance.now();for(const m of ms){
if(m.type==="attributes"&&isL(m.target)&&m.target.getAttribute("data-route-loader")==="exiting")l.exits.push(t);
for(const n of m.addedNodes)if(isL(n)){l.ins.push(t);l.box=b(n);const r=document.querySelector("[data-rail]");
l.rail=r&&getComputedStyle(r).display!=="none"?b(r):null;const tb=document.querySelector("[data-top-bar]");l.bar=tb&&getComputedStyle(tb).display!=="none"?b(tb):null;}
for(const n of m.removedNodes)if(isL(n))l.outs.push(t);}
if(location.pathname!==path){path=location.pathname;l.ready.push(t);}})
.observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:["data-route-loader"]});return "armed"})()'
# Reduced-motion reads (#271): the loader lives about 1s and every ab command is a round trip, so a read after a wait can land
# after the loader is gone. This samples on every frame inside the page, from arming until the loader has shown and left (25s
# at most): the last frame's static facts (visible stickers, status text, status box visible, animations) and whether some
# frame had the column aria-busy with the sticker centred on it. A frame counts once the status line is filled.
SNAP='(()=>{const s=(window.__snap={n:0,facts:"",ok:false}),end=performance.now()+25000;
const loop=()=>{const p=document.querySelector("[data-route-loader]"),t=p&&p.querySelector("[role=status]");
if(t&&t.textContent){const c=document.getElementById("main")?.parentElement,i=p.querySelector("img");
if(c&&i){const a=i.getBoundingClientRect(),b=c.getBoundingClientRect(),r=t.getBoundingClientRect();s.n++;
s.facts=[[...p.querySelectorAll("img")].filter((m)=>getComputedStyle(m.parentElement).display!=="none").length,t.textContent,r.width>1&&r.height>1,document.getAnimations().filter((x)=>p.contains(x.effect.target)).length].join(",");
s.ok=s.ok||(c.getAttribute("aria-busy")==="true"&&Math.abs((a.left+a.right)/2-(b.left+b.right)/2)<2);}}
if(performance.now()<end&&!(s.n>0&&!p))requestAnimationFrame(loop);};loop();return "snap"})()'
# ms from the last click to each recorded moment, as "ins|ready|exits|outs" with ";" between repeats.
TIMES='(()=>{const l=window.__rl,c=l.clicks.at(-1),r=(a)=>a.map((t)=>Math.round(t-c)).join(";");return [r(l.ins),r(l.ready),r(l.exits),r(l.outs)].join("|")})()'
field() { cut -d'|' -f"$2" <<<"$1"; }

open_page() { # open_page <path> <selector that proves it rendered>; the first hit after a start can abort, so retry once
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait "$2" >/dev/null 2>&1
}
open_lab() { open_page "/lab/loader/$1" "h1[data-lab-delay=\"$1\"]" && ev "$ARM" >/dev/null; }
settled() { ab wait --fn '!document.querySelector("[data-route-loader]")' >/dev/null 2>&1; }
go_lab() { # go_lab <ms>: click the lab link, wait for the route and for the loader to be gone
  ab click "a[data-lab-link=\"$1\"]" >/dev/null 2>&1
  ab wait "h1[data-lab-delay=\"$1\"]" >/dev/null 2>&1
  settled
}
slow_from() { # slow_from <path> <selector> <latency>: open a real page with its prefetches blocked, then throttle
  ab network route '*_rsc=*' --abort >/dev/null 2>&1
  open_page "$1" "$2"
  ab network unroute >/dev/null 2>&1
  # The loader fetches its first pile on idle after load; the deal checks below need it there before the throttle.
  ab wait --fn 'performance.getEntriesByType("resource").filter((e)=>/-64@[12]x\.webp$/.test(e.name)).length >= 3' >/dev/null 2>&1
  ev "$ARM" >/dev/null
  throttle_on "$3"
}
# Freeze one frame of the exit wipe for a screenshot: when the panel turns "exiting", copy it outside React with the
# attribute off (so the copy outlives the real one), cards at rest, and the sheet and curve paused at 20 of 150ms
# (about half way along the site curve, which front-loads the move). SHOW_FREEZE turns the attribute back on once the
# real panel is gone, which starts those paused animations.
FREEZE='(()=>{new MutationObserver((ms,o)=>{for(const m of ms){const el=m.target;if(el.getAttribute("data-route-loader")!=="exiting")continue;
o.disconnect();const c=el.cloneNode(true);c.removeAttribute("data-route-loader");c.setAttribute("data-loader-freeze","");
const sheet=c.firstElementChild,curve=sheet.firstElementChild;for(const e of [sheet,curve]){e.style.animationDelay="-20ms";e.style.animationPlayState="paused";}
c.querySelectorAll("img").forEach((i)=>{i.parentElement.style.animation="none";});document.body.append(c);}})
.observe(document.body,{subtree:true,attributes:true,attributeFilter:["data-route-loader"]});return "freeze"})()'
SHOW_FREEZE='(()=>{const c=document.querySelector("[data-loader-freeze]");if(!c)return "none";c.setAttribute("data-route-loader","exiting");return "shown"})()'
DEALT='(()=>{const p=document.querySelector("[data-route-loader]");const c=[...p.querySelectorAll("img")];return [c.length,c.filter((i)=>+getComputedStyle(i.parentElement).opacity===1).length,c.every((i)=>i.complete&&i.naturalWidth>0),p.querySelectorAll("a,button,input,[tabindex]").length,p.contains(document.activeElement),p.querySelector("[role=status]")?.textContent].join(",")})()'

mkdir -p "$SHOTS_DIR"
ab open about:blank >/dev/null 2>&1
ab set viewport 1280 800 >/dev/null 2>&1
ab set media dark >/dev/null 2>&1
open_lab 0 || { echo "FAIL open $BASE_URL/lab/loader/0: is the server up with ENABLE_E2E_ROUTES=1?"; exit 1; }

# AC-1: Writing -> About with the network throttled to 1000ms latency: the loader appears at the 300ms gate over the
# content area, right of the rail, out to the right and bottom edges.
slow_from / '[data-rail] nav a[href="/about"]' 1000
check "AC-1 network throttle on (1000ms latency)" "$(cat "$tmp/throttle.log")" grep -q THROTTLED "$tmp/throttle.log"
ab click '[data-rail] nav a[href="/about"]' >/dev/null 2>&1
ab wait '[data-about]' >/dev/null 2>&1
settled
throttle_off
t="$(ev "$TIMES")"
check "AC-1 throttled navigation commits after about 1s" "got $t" num_in "$(field "$t" 2)" 900 5000
check "AC-1 loader inserted once, at 300-400ms after the click" "got $t" num_in "$(field "$t" 1)" 299 400
got="$(ev '(()=>{const l=window.__rl;return [l.box.left>=l.rail.right,Math.round(l.box.right)===document.documentElement.clientWidth,Math.round(l.box.top),Math.round(l.box.bottom)===innerHeight].join(",")})()')"
check "AC-1 loader covers the content area: right of the rail, to the right and bottom edges" "got $got" eq "$got" "true,true,0,true"

# AC-2 / Doherty: 10 fast navigations never insert the loader. Server-rendered lab routes (0ms <-> 50ms, no prefetch),
# then the real rail links (/ <-> /about, prefetched) and Back / Forward.
open_lab 0
for _ in 1 2 3 4 5; do go_lab 50; go_lab 0; done
got="$(ev '(()=>{const l=window.__rl;return [l.clicks.length,l.ready.length,l.ins.length].join(",")})()')"
check "AC-2 10 lab navigations: loader inserted 0 times" "clicks,commits,inserts = $got" eq "$got" "10,10,0"
got="$(ev '(()=>{const l=window.__rl;return Math.round(Math.max(...l.ready.map((t,i)=>t-l.clicks[i])))})()')"
check "AC-2 the slowest of those 10 committed under 300ms" "got ${got}ms" num_in "$got" 0 299
open_page / '[data-rail] nav a[href="/about"]'
ev "$ARM" >/dev/null
for _ in 1 2 3 4 5; do
  ab click '[data-rail] nav a[href="/about"]' >/dev/null 2>&1
  ab wait '[data-about]' >/dev/null 2>&1
  ab click '[data-rail] nav a[href="/"]' >/dev/null 2>&1
  ab wait --fn 'location.pathname === "/" && !document.querySelector("[data-about]")' >/dev/null 2>&1
done
ab back >/dev/null 2>&1
ab wait '[data-about]' >/dev/null 2>&1
ab forward >/dev/null 2>&1
ab wait --fn 'location.pathname === "/" && !document.querySelector("[data-about]")' >/dev/null 2>&1
ab wait --fn 'performance.now() - window.__rl.ready.at(-1) > 600' >/dev/null 2>&1
got="$(ev '(()=>{const l=window.__rl;return [l.clicks.length,l.ready.length,l.ins.length].join(",")})()')"
check "AC-2 10 rail navigations plus Back and Forward: loader inserted 0 times" "clicks,commits,inserts = $got" eq "$got" "10,12,0"

# AC-3: the route is ready at about 320ms (lab route, 300ms server delay). The loader shows at the gate, stays 180ms
# from showing (REQ-15), then leaves in 150ms.
open_lab 0
go_lab 300
t="$(ev "$TIMES")"
ins="$(field "$t" 1)" ready="$(field "$t" 2)" exit_at="$(field "$t" 3)" out="$(field "$t" 4)"
check "AC-3 route ready between 300 and 400ms" "got $t" num_in "$ready" 300 400
check "AC-3 loader shown at the gate" "got $t" num_in "$ins" 299 400
check "AC-3 held at least 180ms from showing" "shown $ins, exit $exit_at" num_in "$((exit_at - ins))" 175 260
check "AC-3 exit starts no earlier than 480ms" "got $exit_at" num_in "$exit_at" 478 600
check "AC-3 exit takes 150ms (one frame of slack)" "got $((out - exit_at))ms" num_in "$((out - exit_at))" 140 200

# Evidence: mid-deal (all 3 stickers) and one frame of the exit, on real routes throttled to 3000ms, at 1280 and 375.
deal_shot() { # deal_shot <width> <from> <ready selector> <link selector> <arrive condition> <title>
  slow_from "$2" "$3" 3000
  ab click "$4" >/dev/null 2>&1
  ab wait --fn 'window.__rl.ins.length > 0 && performance.now() - window.__rl.ins[0] > 1100' >/dev/null 2>&1
  got="$(ev "$DEALT")"
  check "$1 wide: 3 stickers dealt, all loaded; nothing focusable, focus outside; status line" "got $got" eq "$got" "3,3,true,0,false,Loading $6"
  ab screenshot "$SHOTS_DIR/loader-deal-$1.png" >/dev/null 2>&1
  check "screenshot loader-deal-$1" "" [ -s "$SHOTS_DIR/loader-deal-$1.png" ]
  ev "$FREEZE" >/dev/null
  ab wait --fn "$5" >/dev/null 2>&1
  ab wait '[data-loader-freeze]' >/dev/null 2>&1
  settled
  throttle_off
  ev "$SHOW_FREEZE" >/dev/null
  ab screenshot "$SHOTS_DIR/loader-exit-$1.png" >/dev/null 2>&1
  check "screenshot loader-exit-$1 (frame at 20 of 150ms)" "" [ -s "$SHOTS_DIR/loader-exit-$1.png" ]
  ev '(()=>{document.querySelector("[data-loader-freeze]")?.remove();return 1})()' >/dev/null
}
deal_shot 1280 / '[data-rail] nav a[href="/about"]' '[data-rail] nav a[href="/about"]' '!!document.querySelector("[data-about]")' About

ab set viewport 375 812 >/dev/null 2>&1
deal_shot 375 /about '[data-top-bar] a[data-wordmark]' '[data-top-bar] a[data-wordmark]' 'location.pathname === "/"' Writing
got="$(ev '(()=>{const l=window.__rl;return [l.rail===null,Math.round(l.box.left),Math.round(l.box.right)===document.documentElement.clientWidth,Math.round(l.box.top)===Math.round(l.bar.bottom)].join(",")})()')"
check "375 wide: no rail, the loader spans the width right under the top bar" "got $got" eq "$got" "true,0,true,true"
ab set viewport 1280 800 >/dev/null 2>&1

# AC-4 / INV-4: reduced motion. One static sticker, the visible line "Loading About", nothing animates, and it hides
# at once when the route is ready (no wipe).
ab set media dark reduced-motion >/dev/null 2>&1
slow_from / '[data-rail] nav a[href="/about"]' 1000
ev "$SNAP" >/dev/null
ab click '[data-rail] nav a[href="/about"]' >/dev/null 2>&1
ab wait '[data-route-loader]' >/dev/null 2>&1
# The status line is filled a frame after the panel mounts (a live region that arrives full is often not announced).
ab wait --fn '!!document.querySelector("[data-route-loader] [role=status]")?.textContent' >/dev/null 2>&1
ab screenshot "$SHOTS_DIR/loader-reduced-1280.png" >/dev/null 2>&1
check "screenshot loader-reduced-1280" "" [ -s "$SHOTS_DIR/loader-reduced-1280.png" ]
ab wait '[data-about]' >/dev/null 2>&1
settled
throttle_off
got="$(ev '(()=>{const s=window.__snap;return [s.n>0,s.facts].join(",")})()')"
check "AC-4 one static sticker, visible 'Loading About', no animation" "got $got" eq "$got" "true,1,Loading About,true,0"
got="$(ev '(()=>{const s=window.__snap;return [s.n>0,s.ok].join(",")})()')"
check "content column is aria-busy; the sticker is centred on the column" "got $got" eq "$got" "true,true"
t="$(ev "$TIMES")"
check "AC-4 no exit phase, gone within a frame of the route being ready" "got $t" eval '[ -z "$(field "$t" 3)" ] && num_in "$(( $(field "$t" 4) - $(field "$t" 2) ))" 0 40'
ab set media dark >/dev/null 2>&1

exit "$failed"
