#!/usr/bin/env bash
# E01 animated icons flow (#19): hover/focus nudge, toggles, one at a time, reduced motion, screenshots.
# Needs a running dev server: npm run dev -- -p 3102   (page: /icons-lab, dev only)
# Env: BASE_URL (default http://localhost:3102), SHOTS_DIR (default results/e01/shots).
# No -e: every check prints PASS/FAIL. Timing is read inside the page in the same task as the event, so agent-browser
# latency cannot hide a slow start: "started" means a Web Animation exists on a glyph part synchronously after the event.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3102}"
SHOTS_DIR="${SHOTS_DIR:-results/e01/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e01-icons-$$)"
failed=0
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
# Script on stdin, run as an async IIFE (own scope; `await` and `return` allowed); one string result out.
ev() { { printf '(async () => {\n'; cat; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

open_page() {
  ab open "$BASE_URL/icons-lab" >/dev/null 2>&1 || ab open "$BASE_URL/icons-lab" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait "[data-icon=theme]" >/dev/null 2>&1
}

# Page helper, installed once per load: describes the running Web Animations on one icon's glyph parts.
HELPER='window.__ic = {
  sel: (n) => document.querySelector("[data-icon=" + n + "]"),
  anims: (n) => [...window.__ic.sel(n).querySelectorAll("svg *")].flatMap((e) => e.getAnimations()),
  running: () => [...new Set(document.getAnimations().filter((a) => a.playState === "running" && a.effect && a.effect.target && a.effect.target.closest && a.effect.target.closest("svg")).map((a) => a.effect.target.closest("button").dataset.icon))],
  info: (n) => window.__ic.anims(n).map((a) => { const t = a.effect.getTiming(); const k = a.effect.getKeyframes()[0]; return { d: t.duration, e: t.easing, p: Object.keys(k).filter((x) => !["offset","computedOffset","easing","composite"].includes(x)).sort().join("+") }; }),
};'

ICONS="theme search menu copy chevron dockTop dockList"
STATEFUL="theme menu copy chevron"
EASE_RE='^cubic-bezier\(0?\.23, ?1, ?0?\.32, ?1\)$'

ab open about:blank >/dev/null 2>&1
ab set viewport 1280 800 >/dev/null 2>&1
ab set media light >/dev/null 2>&1
open_page || { echo "FAIL open $BASE_URL/icons-lab: navigation failed"; exit 1; }
echo "$HELPER" | ev >/dev/null

# --- markup: native button, label on the button, svg aria-hidden, 44px target
for n in $ICONS; do
  got="$(echo "const b=window.__ic.sel('$n');return b.tagName+'|'+(b.getAttribute('aria-label')||'')+'|'+b.querySelector('svg').getAttribute('aria-hidden')+'|'+Math.round(b.getBoundingClientRect().width)+'x'+Math.round(b.getBoundingClientRect().height)" | ev)"
  [[ "$got" =~ ^BUTTON\|.+\|true\|44x44$ ]] && echo "PASS markup $n ($got)" || { echo "FAIL markup $n: got $got"; failed=1; }
done

# --- AC-1: hover (pointer events) starts one transform animation < 180ms, 150ms on the site curve
for n in $ICONS; do
  got="$(cat <<JS | ev
const b = window.__ic.sel('$n'); b.blur();
const t0 = performance.now();
b.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
const dt = performance.now() - t0, i = window.__ic.info('$n');
b.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse' }));
return i.length + '|' + (i[0] ? i[0].d : '') + '|' + (i[0] ? i[0].e : '') + '|' + (i[0] ? i[0].p : '') + '|' + (dt < 180)
JS
)"
  IFS='|' read -r cnt dur easing props fast <<<"$got"
  ok=0; [ "$cnt" = 1 ] && [ "$dur" = 150 ] && [[ "$easing" =~ $EASE_RE ]] && [ "$props" = transform ] && [ "$fast" = true ] && ok=1
  [ $ok = 1 ] && echo "PASS AC-1 hover $n: 1 anim, 150ms, site curve, transform only, started in <180ms" || { echo "FAIL AC-1 hover $n: got $got"; failed=1; }
done

# --- AC-1: a real pointer hover and a real Tab focus leave the nudge pose on the glyph
for n in search dockTop; do
  ab hover "[data-icon=$n]" >/dev/null 2>&1; ab wait 300 >/dev/null 2>&1
  got="$(echo "return getComputedStyle(window.__ic.sel('$n').querySelector('[data-part=nudge]')).transform" | ev)"
  [[ "$got" =~ ^matrix ]] && [ "$got" != "matrix(1, 0, 0, 1, 0, 0)" ] && echo "PASS AC-1 real hover $n holds the nudge pose ($got)" || { echo "FAIL AC-1 real hover $n: transform none"; failed=1; }
done
ab hover body >/dev/null 2>&1
open_page; echo "$HELPER" | ev >/dev/null
for _ in 1 2 3; do # the first stops are the skip link; Tab until an icon has focus
  ab press Tab >/dev/null 2>&1
  [ "$(echo "return !!document.activeElement.dataset.icon" | ev)" = true ] && break
done
ab wait 300 >/dev/null 2>&1
got="$(echo "return document.activeElement.dataset.icon + '|' + getComputedStyle(document.activeElement.querySelector('[data-part=nudge]')).transform" | ev)"
[[ "$got" =~ ^theme\|(matrix|rotate) ]] && echo "PASS AC-1 Tab focus nudges the first icon ($got)" || { echo "FAIL AC-1 Tab focus: got $got"; failed=1; }

# --- AC-1: the toggle of each stateful icon runs 180 or 400ms on the site curve, transform/opacity only
for n in $STATEFUL; do
  got="$(cat <<JS | ev
const b = window.__ic.sel('$n'); b.click();
await new Promise((r) => requestAnimationFrame(() => r()));
const i = window.__ic.info('$n');
return i.length + '|' + [...new Set(i.map((x) => x.d))].join(',') + '|' + [...new Set(i.map((x) => x.e))].join(',') + '|' + [...new Set(i.map((x) => x.p))].join(',')
JS
)"
  IFS='|' read -r cnt durs easings propset <<<"$got"
  ok=0; { [ "$durs" = 180 ] || [ "$durs" = 400 ]; } && [[ "$easings" =~ $EASE_RE ]] && [[ "$propset" =~ ^(transform|opacity|opacity\+transform)(,(transform|opacity|opacity\+transform))*$ ]] && [ "$cnt" -ge 1 ] && ok=1
  [ $ok = 1 ] && echo "PASS AC-1 toggle $n: $cnt anim(s), $durs ms, site curve, $propset" || { echo "FAIL AC-1 toggle $n: got $got"; failed=1; }
  ab wait 500 >/dev/null 2>&1
done

# --- regression (zero-matrix bug, found by the first screenshots): after hover-out and after a toggle, the glyph is back
# at an identity or nudge pose and still has a box (a collapsed matrix made it vanish).
open_page; echo "$HELPER" | ev >/dev/null
for n in $ICONS; do
  got="$(cat <<JS | ev
const b = window.__ic.sel('$n'), g = b.querySelector('[data-part=nudge]');
b.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
await new Promise((r) => setTimeout(r, 300));
b.dispatchEvent(new PointerEvent('pointerout', { bubbles: true, pointerType: 'mouse' }));
await new Promise((r) => setTimeout(r, 300));
b.click();
await new Promise((r) => setTimeout(r, 500));
return getComputedStyle(g).transform + '|' + (g.getBoundingClientRect().width > 8)
JS
)"
  [ "$got" = "matrix(1, 0, 0, 1, 0, 0)|true" ] && echo "PASS glyph $n back at rest with a box after hover-out and click" || { echo "FAIL glyph $n: got $got"; failed=1; }
done

# --- AC-2: rapid focus across three icons leaves at most one icon animating, and the glyph left behind rests
open_page; echo "$HELPER" | ev >/dev/null
got="$(cat <<'JS' | ev
const out = [];
for (const n of ['theme', 'search', 'menu', 'copy']) { window.__ic.sel(n).focus(); out.push(window.__ic.running().join('+')); }
return out.join(',') + '|' + getComputedStyle(window.__ic.sel('theme').querySelector('[data-part=nudge]')).transform
JS
)"
IFS='|' read -r seq theme_t <<<"$got"
ok=0; [ "$seq" = "theme,search,menu,copy" ] && { [ "$theme_t" = none ] || [ "$theme_t" = "matrix(1, 0, 0, 1, 0, 0)" ]; } && ok=1
[ $ok = 1 ] && echo "PASS AC-2 rapid focus: one animating icon at each step ($seq), earlier glyph at rest" || { echo "FAIL AC-2 rapid focus: got $got"; failed=1; }
ab press Tab >/dev/null 2>&1; ab press Tab >/dev/null 2>&1
got="$(echo "return window.__ic.running().length" | ev)"
check "AC-2 real Tab Tab: at most one icon animating" "got $got" test "${got:-9}" -le 1
# A toggle in flight is taken over by a hover elsewhere: only the new icon runs.
got="$(cat <<'JS' | ev
window.__ic.sel('menu').click();
await new Promise((r) => requestAnimationFrame(() => r()));
const a = window.__ic.running().join('+');
window.__ic.sel('search').dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
return a + '>' + window.__ic.running().join('+') + '|' + window.__ic.sel('menu').dataset.state + '|' + getComputedStyle(window.__ic.sel('menu').querySelector('[data-part=top]')).transform
JS
)"
IFS='|' read -r run mstate mtop <<<"$got"
ok=0; [ "$run" = "menu>search" ] && [ "$mstate" = open ] && [ "$mtop" = "matrix(0.707107, 0.707107, -0.707107, 0.707107, 0, 6)" ] && ok=1
[ $ok = 1 ] && echo "PASS AC-2 takeover: menu toggle snapped to its open pose when search started ($run)" || { echo "FAIL AC-2 takeover: got $got"; failed=1; }

# --- #136: quick pointer crossings never strand a glyph in a hover pose. After any hover/leave sequence (and a click then
# a cross), with the pointer on nothing, every icon's nudge group is the identity and no animation runs.
rest_after() { # rest_after <label> ; reads the page: "<animations>|<non-rest icons>"
  local label="$1" got
  got="$(cat <<'JS' | ev
await new Promise((r) => setTimeout(r, 1000));
const bad = [...document.querySelectorAll('[data-icon]')].filter((b) => { const t = getComputedStyle(b.querySelector('[data-part=nudge]')).transform; return t !== 'none' && t !== 'matrix(1, 0, 0, 1, 0, 0)'; }).map((b) => b.dataset.icon + '=' + getComputedStyle(b.querySelector('[data-part=nudge]')).transform);
return document.getAnimations().length + '|' + bad.join(';')
JS
)"
  [ "$got" = "0|" ] && echo "PASS #136 $label: every glyph at rest, no animation" || { echo "FAIL #136 $label: got $got"; failed=1; }
}
CROSS='window.__x = { ev: (e, t) => e.dispatchEvent(new PointerEvent(t, { bubbles: true, pointerType: "mouse" })), wait: (ms) => new Promise((r) => setTimeout(r, ms)), el: (n) => window.__ic.sel(n) };'
for gap in 10 60 140; do
  open_page; echo "$HELPER" | ev >/dev/null; echo "$CROSS" | ev >/dev/null
  cat <<JS | ev >/dev/null
const { ev, wait, el } = window.__x;
const order = ['theme', 'search', 'menu', 'search', 'theme'];
for (let round = 0; round < 3; round++) {
  for (const n of order) { ev(el(n), 'pointerover'); await wait($gap); ev(el(n), 'pointerout'); }
}
return 'done'
JS
  rest_after "cross theme>search>menu>search>theme x3, ${gap}ms gaps"
done
open_page; echo "$HELPER" | ev >/dev/null; echo "$CROSS" | ev >/dev/null
cat <<'JS' | ev >/dev/null
const { ev, wait, el } = window.__x;
ev(el('search'), 'pointerover'); await wait(140);
el('search').click(); await wait(20);
ev(el('search'), 'pointerout'); ev(el('dockTop'), 'pointerover'); await wait(140);
ev(el('dockTop'), 'pointerout');
return 'done'
JS
rest_after "click then cross to a neighbour in the same tick"
open_page; echo "$HELPER" | ev >/dev/null; echo "$CROSS" | ev >/dev/null
cat <<'JS' | ev >/dev/null
const { ev, wait, el } = window.__x;
const names = ['theme', 'search', 'menu', 'copy', 'chevron', 'dockTop', 'dockList'];
let seed = 7; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
let cur = null;
for (let i = 0; i < 60; i++) {
  const n = names[Math.floor(rnd() * names.length)];
  if (cur) ev(el(cur), 'pointerout');
  ev(el(n), 'pointerover'); cur = n;
  if (rnd() < 0.2) el(n).click();
  await wait(Math.floor(rnd() * 160));
}
ev(el(cur), 'pointerout');
return 'done'
JS
rest_after "60 random hovers, clicks and 0-160ms gaps"

# --- shots: rest, hover, toggled per icon (1280 and 375)
shoot() { ab screenshot "[data-icon=$1]" "$SHOTS_DIR/icons-ours-$1-$2.png" >/dev/null 2>&1; }
open_page; echo "$HELPER" | ev >/dev/null
for n in $ICONS; do shoot "$n" rest; done
for n in $ICONS; do ab hover "[data-icon=$n]" >/dev/null 2>&1; ab wait 260 >/dev/null 2>&1; shoot "$n" hover; done
ab hover body >/dev/null 2>&1
for n in $STATEFUL; do ab click "[data-icon=$n]" >/dev/null 2>&1; ab hover body >/dev/null 2>&1; ab wait 500 >/dev/null 2>&1; shoot "$n" toggled; done
ab screenshot "$SHOTS_DIR/icons-ours-lab-1280.png" >/dev/null 2>&1
ab set viewport 375 812 >/dev/null 2>&1
ab screenshot "$SHOTS_DIR/icons-ours-lab-375.png" >/dev/null 2>&1
got="$(echo "return document.documentElement.scrollWidth <= window.innerWidth" | ev)"
check "375px: no horizontal scroll" "got $got" eq "$got" true
check "screenshots written" "" [ -s "$SHOTS_DIR/icons-ours-lab-1280.png" ] 

# --- AC-3: reduced motion: nothing animates; toggles show their final pose at once
ab set viewport 1280 800 >/dev/null 2>&1
ab set media light reduced-motion >/dev/null 2>&1
open_page; echo "$HELPER" | ev >/dev/null
got="$(cat <<'JS' | ev
let max = 0; const dbg = [];
for (const n of ['theme', 'search', 'menu', 'copy', 'chevron', 'dockTop', 'dockList']) {
  const b = window.__ic.sel(n);
  b.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
  b.focus(); b.click();
  await new Promise((r) => requestAnimationFrame(() => r()));
  max = Math.max(max, document.getAnimations().length);
}
return max + '|' + matchMedia('(prefers-reduced-motion: reduce)').matches + '|' + window.__ic.sel('menu').dataset.state + '|' + getComputedStyle(window.__ic.sel('menu').querySelector('[data-part=top]')).transform + '|' + getComputedStyle(window.__ic.sel('chevron').querySelector('[data-part=chevron]')).transform
JS
)"
IFS='|' read -r maxanim rm mstate mtop ctrans <<<"$got"
ok=0; [ "$maxanim" = 0 ] && [ "$rm" = true ] && [ "$mstate" = open ] && [ "$mtop" = "matrix(0.707107, 0.707107, -0.707107, 0.707107, 0, 6)" ] && [ "$ctrans" = "matrix(-1, 0, 0, -1, 0, 0)" ] && ok=1
[ $ok = 1 ] && echo "PASS AC-3 reduced motion: 0 animations on hover, focus and click; final poses painted ($got)" || { echo "FAIL AC-3 reduced motion: got $got"; failed=1; }
ab set media light >/dev/null 2>&1

[ $failed = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
