#!/usr/bin/env bash
# E02 code morph, animated (#56 part a): AC-1 the three-beat morph on EASE (leaving fade 0-110ms, shared tokens FLIP
# over 400ms, entering lines at 270 + i*s ms, s = n > 1 ? min(14, 20/(n-1)) : 0, all settled by 440ms), AC-2 one gutter
# bar per changed line, AC-3 reduced motion swaps at once with no animation, plus Doherty (first move <= 50ms) and
# rapid changes leaving one clean panel.
# Needs a PRODUCTION server on the fixtures:
#   CONTENT_DIR=tests/fixtures/content npm run build && CONTENT_DIR=tests/fixtures/content npx next start -p 3101
# Env: BASE_URL (default http://localhost:3104). No -e: every check prints PASS/FAIL; exit 1 when one fails.
# Every wait is on a condition, never a fixed delay. Timings are read from the tokens' WAAPI animations (Motion drives
# opacity, filter and transform with WAAPI) and from rAF samples on the document timeline.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3104}"
SESSION="$(agent-browser session id --scope worktree --prefix e02-morph)"
ARTICLE=/writing/uj1-fixture
failed=0

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { # prints the eval result; an eval that fails prints EVAL-ERROR and why, never an empty string (#204)
  local out err
  err="$(mktemp)"
  out="$({ printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>"$err")"
  if [ -z "$out" ]; then echo "EVAL-ERROR $(tr '\n' ' ' <"$err" | head -c 200)"; else tr -d '"\r' <<<"$out"; fi
  rm -f "$err"
}
eq() { [ "$1" = "$2" ]; }
le() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a<=b)}'; }
until_true() { ev "for (let i = 0; i < 100; i++) { if ($1) return 'true'; await new Promise((r) => setTimeout(r, 50)); } return 'false'"; } # <= 5s
trap 'ab close >/dev/null 2>&1 || true' EXIT

B='document.querySelectorAll("[data-code-morph]")'
ISLAND="$B[0].querySelectorAll('[role=tab]').length === 3"
IDLE="document.getAnimations().length === 0"

fresh() { # fresh <media...>: a new page load at 1280x800, waiting for the island
  ab open about:blank >/dev/null 2>&1
  ab set viewport 1280 800 >/dev/null 2>&1
  ab set media "$@" >/dev/null 2>&1
  ab console --clear >/dev/null 2>&1
  ab open "$BASE_URL$ARTICLE" >/dev/null 2>&1 || ab open "$BASE_URL$ARTICLE" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  until_true "$ISLAND" >/dev/null
  # #204: under load the media emulation is sometimes lost across the navigation; send it again until the page agrees
  local want=false
  [[ " $* " == *" reduced-motion "* ]] && want=true
  for _ in 1 2 3; do
    [ "$(ev "return matchMedia('(prefers-reduced-motion: reduce)').matches")" = "$want" ] && break
    ab set media "$@" >/dev/null 2>&1
  done
  check "the page reports prefers-reduced-motion = $want before any measuring" "" eq "$(ev "return matchMedia('(prefers-reduced-motion: reduce)').matches")" "$want"
  ev "$B[0].scrollIntoView({ block: 'center' }); return 1" >/dev/null
}

# Shared helpers injected into every measuring eval. Expected values come from the panels' text, not from the code
# under test: a line-level LCS on trimmed text (blank lines never count) gives the changed and the leaving lines.
read -r -d '' LIB <<'JS'
const b = document.querySelectorAll('[data-code-morph]')[0];
const tabs = [...b.querySelectorAll('[role=tab]')];
const panels = [...b.querySelectorAll('[data-step]')];
const linesOf = (p) => [...p.querySelectorAll('[data-line]')];
const frame = () => new Promise((r) => requestAnimationFrame(r));
const now = () => document.timeline.currentTime;
// unmatched(a, b): indices of non-blank lines of b that a line-level LCS on trimmed text does not match
const unmatched = (a, bb) => {
  const A = a.map((l) => l.textContent.trim()), Bt = bb.map((l) => l.textContent.trim());
  const L = Array.from({ length: A.length + 1 }, () => new Array(Bt.length + 1).fill(0));
  for (let i = A.length - 1; i >= 0; i--) for (let j = Bt.length - 1; j >= 0; j--) L[i][j] = A[i] && A[i] === Bt[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const hit = new Set();
  for (let i = 0, j = 0; i < A.length && j < Bt.length; ) {
    if (A[i] && A[i] === Bt[j] && L[i][j] === L[i + 1][j + 1] + 1) { hit.add(j); i++; j++; } else if (L[i + 1][j] >= L[i][j + 1]) i++; else j++;
  }
  return Bt.flatMap((t, j) => (t && !hit.has(j) ? [j] : []));
};
const solid = (line) => [...line.querySelectorAll('[data-token]')].filter((t) => t.textContent.trim());
// the site curve, cubic-bezier(.23,1,.32,1), solved for y at x by bisection
const EASE = (x) => { const c = (p1, p2, t) => 3 * p1 * t * (1 - t) ** 2 + 3 * p2 * t * t * (1 - t) + t ** 3; let lo = 0, hi = 1; for (let k = 0; k < 40; k++) { const m = (lo + hi) / 2; if (c(0.23, 0.32, m) < x) lo = m; else hi = m; } return c(1, 1, (lo + hi) / 2); };
const ty = (el) => { const m = getComputedStyle(el).transform; return m === 'none' ? 0 : Number(m.match(/-?[\d.e-]+/g).at(-1)); };
const opacityAnims = (el) => el.getAnimations().filter((a) => a.effect.getKeyframes().some((k) => 'opacity' in k));
const visible = () => panels.flatMap((p, i) => (getComputedStyle(p).visibility === 'visible' ? [i] : [])).join('');
const residue = () => [...b.querySelectorAll('[data-token]')].filter((t) => t.getAttribute('style')).length;
const bars = (p) => linesOf(p).flatMap((l, i) => (l.querySelector('[data-gutter-bar]') ? [i] : [])).join(',');
JS
lib_ev() { printf '%s\n%s' "$LIB" "$1" | ev; }

# Warm-up: hover the tablist (prefetch), then change steps until a change animates; the runner is loaded from then on.
warm() {
  lib_ev "
    b.querySelector('[role=tablist]').dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
    for (let k = 0; k < 60; k++) {
      tabs[k % 2 ? 0 : 1].click();
      await frame();
      if (!document.getAnimations().length) { await new Promise((r) => setTimeout(r, 100)); continue; }
      // One full 1 -> 3 -> 1 round first: a fresh headless profile compiles the blur pipeline on first use (one stall of
      // up to 300ms, measured), which a real browser's shader cache does not repeat.
      for (const to of [0, 2, 0]) { while (document.getAnimations().length) await frame(); tabs[to].click(); }
      while (document.getAnimations().length) await frame();
      await frame();
      return 'warm';
    }
    tabs[0].click(); return 'cold';"
}

# --- preflight: a production build on the fixtures ------------------------------------------------------------------
headers="$(curl -s -D - -o /dev/null "$BASE_URL$ARTICLE" 2>/dev/null | tr -d '\r')"
if ! printf '%s' "$headers" | grep -qi '^HTTP/.* 200'; then echo "FAIL preflight: $BASE_URL$ARTICLE is not 200. Build and start on CONTENT_DIR=tests/fixtures/content (header of this file)."; exit 1; fi
if ! printf '%s' "$headers" | grep -qi '^cache-control:.*s-maxage'; then echo "FAIL preflight: not a production build (dev server). Run next build, then next start."; exit 1; fi
echo "PASS preflight: production build on $BASE_URL"

# --- AC-1 / AC-2 / Doherty: step 1 -> step 3 (4 inserted lines, the closing bracket moves down 4 lines) --------------
ab open about:blank >/dev/null 2>&1
check "#204 ev reports a failing eval as EVAL-ERROR, not an empty string" "" eq "$(ev 'throw new Error("boom")' | cut -c1-10)" EVAL-ERROR
fresh light
check "AC-1 the runner loads after a hover on the tabs and a step change animates" "" eq "$(warm)" warm
got="$(lib_ev "
  const N = panels[2], last = linesOf(N).at(-1), tok = solid(last)[0];
  const changed = unmatched(linesOf(panels[0]), linesOf(N)), n = changed.length, s = n > 1 ? Math.min(14, 20 / (n - 1)) : 0;
  const t0 = performance.now();
  tabs[2].click();
  const move = tok.getAnimations().find((a) => a.effect.getKeyframes().some((k) => 'transform' in k));
  if (!move) return 'no WAAPI transform animation on the moved token';
  // lines above the first change sit at the same place in both steps: none of their tokens may move
  const P0 = linesOf(panels[0]), fixed = linesOf(N).filter((l, i) => i < changed[0] && P0[i]?.textContent === l.textContent).flatMap(solid);
  const still = fixed.length + ':' + fixed.filter((t) => t.getAnimations().some((a) => a.effect.getKeyframes().some((k) => 'transform' in k))).length;
  const y0 = Number(String(move.effect.getKeyframes()[0].transform).match(/-?[\d.]+/g)?.at(-1)), entering = changed.flatMap((i) => solid(linesOf(N)[i]));
  // entering timing: every entering token's opacity animation has delay 270 + i*s and ends by 440
  const bad = [], ends = [];
  const mt = move.effect.getTiming();
  if (Math.abs(mt.duration - 400) > 2 || mt.delay) bad.push('move ' + mt.delay + '+' + mt.duration);
  changed.forEach((li, i) => solid(linesOf(N)[li]).forEach((t) => {
    const a = opacityAnims(t)[0];
    if (!a) { bad.push('line ' + li + ' no opacity animation'); return; }
    const { delay, duration } = a.effect.getTiming();
    ends.push(delay + duration);
    if (Math.abs(delay - (270 + i * s)) > 2) bad.push('line ' + li + ' delay ' + delay);
  }));
  // Sampled on rAF: a frame gap (headless Chrome stalls on its first blur rasters) only widens the window between two
  // samples, so each bound is read on the side it constrains: last moving sample <= 430, first identity sample >= 370.
  let first = null, identityAt = null, lastMoving = null, fit = null, lastFaded = null, start = null, gap = 0, prevT = performance.now();
  while (performance.now() - t0 < 600) {
    await frame();
    gap = Math.max(gap, performance.now() - prevT);
    prevT = performance.now();
    const y = ty(tok);
    if (first === null && y !== 0) first = performance.now() - t0; // before startTime: a pending animation already paints
    start ??= move.startTime; // Motion cancels the WAAPI animation at its end, which clears startTime
    if (start === null) continue;
    const el = now() - start;
    const identity = /^(none|matrix\(1,0,0,1,0,0\))$/.test(getComputedStyle(tok).transform.replace(/\s/g, ''));
    if (!identity) lastMoving = el;
    else if (identityAt === null && first !== null) identityAt = el;
    if (el >= 185 && el <= 215 && fit === null) fit = Math.abs((1 - y / y0) - EASE(el / 400));
    if (!entering.every((t) => getComputedStyle(t).opacity === '1')) lastFaded = el;
  }
  return [n, Math.round(first ?? -1), Math.round(lastMoving ?? 9999) + '-' + Math.round(identityAt ?? -1), (fit ?? 9).toFixed(3), Math.round(lastFaded ?? 9999), Math.round(Math.max(...ends)), bad.join(';') || 'ok', y0 < 0, Math.round(gap), still].join('|');
")"
IFS='|' read -r n first identity fit faded maxend timing moved_up gap still <<<"$got"
echo "  0->2: changed lines $n, first move ${first}ms, last moving|first identity sample ${identity}ms, EASE error at 200ms $fit, last sample with an entering token below opacity 1 ${faded}ms, last entering end ${maxend}ms, longest frame ${gap}ms"
check "AC-1 the step change animates on WAAPI (got: $got)" "" eq "$(echo "$got" | grep -c '|')" 1
check "AC-1 the fixture's step 1 -> 3 changes 4 lines and the closing bracket moves down (n|moved)" "" eq "$n|$moved_up" "4|true"
check "AC-1 tokens on the unchanged lines above the change get no transform animation (tokens:moving $still)" "" eq "$(echo "${still:-0:x}" | awk -F: '{print ($1>0 && $2==0)}')" 1
check "Doherty: first transform change <= 50ms after the click (${first}ms)" "" le "${first:-999}" 50
check "AC-1 shared token reaches identity at 400 +- 30ms: moving at no sample after 430, identity at no sample before 370 (${identity}ms)" "" eq "$(echo "${identity:-x-x}" | awk -F- '{print ($1<=430 && $2>=370)}')" 1
check "AC-1 shared token progress at 200ms fits EASE within 0.05 (error $fit)" "" le "${fit:-9}" 0.05
check "AC-1 shared move runs 0-400ms; entering delays = 270 + i*s (cap s = min(14, 20/(n-1))) +- 2ms ($timing)" "" eq "$timing" ok
check "AC-1 entering animations end by 440ms (${maxend}ms)" "" le "${maxend:-999}" 440
check "AC-1 entering tokens all opaque by 457ms: no sample after 457 sees one below opacity 1 (last ${faded}ms)" "" le "${faded:-9999}" 457
until_true "$IDLE" >/dev/null
got="$(lib_ev "return bars(panels[2]) + '|' + unmatched(linesOf(panels[0]), linesOf(panels[2])).join(',') + '|' + b.querySelectorAll('[data-gutter-bar]').length + '|' + visible() + '|' + residue()")"
IFS='|' read -r barlines expected barcount vis res <<<"$got"
check "AC-2 one gutter bar per changed line, on those lines (bars on|changed lines)" "got $got" eq "$barlines" "$expected"
check "AC-2 gutter bars only in the shown step ($barcount)" "" eq "$barcount" "$(echo "$expected" | tr ',' '\n' | grep -c .)"
check "AC-1 at rest: only step 3 visible, no inline styles left on tokens (visible|residue)" "" eq "$vis|$res" "2|0"
got="$(lib_ev "const bar = b.querySelector('[data-gutter-bar]'), r = bar.getBoundingClientRect(), l = bar.parentElement.getBoundingClientRect(); return Math.round(r.width) + '|' + (bar.getAttribute('aria-hidden')) + '|' + (r.right <= l.left + 1) + '|' + (Math.abs(r.top - l.top) <= 3)")"
check "AC-2 bar is 2px wide, aria-hidden, in the gutter left of its line (width|hidden|left|top)" "got $got" eq "$got" "2|true|true|true"
ab screenshot results/e02/shots/i56-codemorph-bars-1280.png >/dev/null 2>&1

# --- AC-1 leaving: step 3 -> step 1, the 4 extra lines blur out in place by 130ms ------------------------------------
got="$(lib_ev "
  const P = panels[2], gone = unmatched(linesOf(panels[0]), linesOf(P)).flatMap((i) => solid(linesOf(P)[i]));
  const t0 = performance.now();
  tabs[0].click();
  const anims = gone.map((t) => opacityAnims(t)[0]);
  if (anims.some((a) => !a)) return 'no opacity animation on a leaving token';
  let zeroAt = null, start = null;
  while (performance.now() - t0 < 300) {
    await frame();
    start ??= anims[0].startTime;
    if (start === null) continue;
    const el = now() - start;
    if (zeroAt === null && gone.every((t) => getComputedStyle(t).opacity === '0')) zeroAt = el;
  }
  return gone.length + '|' + Math.round(zeroAt ?? -1);
")"
check "AC-1 leaving tokens of the 4 dropped lines are opacity 0 by 130ms (count|ms: $got)" "" eq "$(echo "$got" | awk -F'|' '{print ($1>0 && $2>=0 && $2<=130)}')" 1
until_true "$IDLE" >/dev/null
check "AC-2 step 3 -> 1 adds no lines: no gutter bars; one panel visible; no residue (bars|visible|residue)" "" eq "$(lib_ev "return b.querySelectorAll('[data-gutter-bar]').length + '|' + visible() + '|' + residue()")" "0|0|0"

# --- edge: three changes one frame apart: each cancels the last, the last step shows clean ------------------------------
got="$(lib_ev "tabs[1].click(); await frame(); tabs[2].click(); await frame(); tabs[1].click(); while (document.getAnimations().length) await frame(); await frame();
  return tabs.findIndex((t) => t.getAttribute('aria-selected') === 'true') + '|' + visible() + '|' + residue() + '|' + bars(panels[1]) + '|' + unmatched(linesOf(panels[2]), linesOf(panels[1])).join(',')")"
check "edge rapid 0->1->2->1: tab 2 selected, only step 2 visible, no residue, bars = changed lines vs step 3 (sel|vis|res|bars|expected)" "got $got" eq "$got" "1|1|0||"
check "no console errors" "" eq "$(ab console 2>/dev/null | grep -c '^\[error\]')" 0

# --- AC-3: reduced motion: instant swap, zero animations, final text in the next frame --------------------------------
fresh light reduced-motion
got="$(lib_ev "
  b.querySelector('[role=tablist]').dispatchEvent(new PointerEvent('pointerover', { bubbles: true }));
  const out = [];
  for (let k = 0; k < 40; k++) {
    const to = k % 2 ? 0 : 1;
    tabs[to].click();
    await frame();
    out.push(document.getAnimations().length + ':' + (visible() === String(to)) + ':' + (getComputedStyle(panels[to]).visibility === 'visible' && panels[to].textContent.length > 0));
    // the runner is in once a 1 -> 2 change shows its gutter bars (step 2 adds 2 lines)
    if (to === 1 && b.querySelectorAll('[data-gutter-bar]').length) return 'runner|' + [...new Set(out)].join(',') + '|' + bars(panels[1]);
    await new Promise((r) => setTimeout(r, 100));
  }
  return 'cold|' + [...new Set(out)].join(',');
")"
check "AC-3 reduced motion: every change, before and after the runner loads, runs 0 animations and shows the final step next frame (runner|anims:visible:text|bars)" "got $got" eq "$got" "runner|0:true:true|4,5"

exit $failed
