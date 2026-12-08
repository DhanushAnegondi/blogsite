#!/usr/bin/env bash
# E06 response (#78, part [a]). The response slot under a message holds the QSL receipt stub: AC-1 it is there with empty
# blanks in the frame after the submit, then fills (Rcvd date-time, Words, Images, a 56px sticker) from the server's
# answer, and Doherty: the page adds under 400ms to the server's answer (a 600ms one is injected, so a loaded dev box cannot
# fail it, issue 301); AC-2 the Rcvd equals the last "## "
# heading in suggestions.md; AC-3 a forced 500 shows NOT LOGGED, "Not saved: {reason}." and a 44px Try again that resends
# the same text once (and an empty 404 reads "the server answered 404"); AC-4 the slot holds nothing but the receipt in
# the saved state (no model text, no caret, no streaming).
# Needs a dev server with the flag on and a fresh notes folder, on the worktree's own port:
#   rm -rf scratch/e06-response && ENABLE_SUGGESTIONS=1 SUGGESTIONS_DIR=scratch/e06-response npx next dev -p 3102
#   BASE_URL=http://localhost:3102 bash tests/e2e/e06-response.sh
# Env: BASE_URL (default http://localhost:3102), SUGGESTIONS_DIR (default scratch/e06-response, as the server's),
# SHOTS_DIR (default D:/Projects/WebDesign/Blogsite/results/e06/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
# Timing is taken inside the page (one agent-browser call costs more than 400ms). agent-browser `network route` cannot set
# a status, so a page-level fetch wrapper records each POST and forces the 500 and the 404.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3102}"
NOTES="${SUGGESTIONS_DIR:-scratch/e06-response}/suggestions.md"
SHOTS_DIR="${SHOTS_DIR:-D:/Projects/WebDesign/Blogsite/results/e06/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e06-response-$$)"
TA="main textarea"
BTN="[data-liquid-button]"
# 75s: one eval can wait send's 30s first-caption cap and then until's 30s (issue 312).
export AGENT_BROWSER_DEFAULT_TIMEOUT="${AGENT_BROWSER_DEFAULT_TIMEOUT:-75000}"
failed=0
RUN="$$-$(date +%s)"
mkdir -p "$SHOTS_DIR"
EVERR="$(mktemp -d)/ev.err" # stderr of the last eval (truncated per call), cited by a FAIL that has nothing after "got" (issues 318, 353); fresh() logs its opens to $EVERR.open

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else [ "$detail" = "got " ] && detail="got nothing, eval stderr in $EVERR: $(tail -n 1 "$EVERR" 2>/dev/null)"; echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { { printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>"$EVERR" | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
kv() { printf '%s' "$got" | tr ';' '\n' | awk -F= -v k="$1" '$1==k{print substr($0, length(k)+2)}'; }
trap 'agent-browser --session "$SESSION" close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <width> <height>: a new /suggestions load at that size, waiting for the composer; 3 tries, then one FAIL and stop
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$1" "$2" >/dev/null 2>&1
  ab set media light >/dev/null 2>&1
  local i
  for i in 1 2 3; do # the first open from about:blank can abort (net::ERR_ABORTED)
    ab open "$BASE_URL/suggestions" >/dev/null 2>>"$EVERR.open" || continue
    ab wait --load load >/dev/null 2>&1
    AGENT_BROWSER_DEFAULT_TIMEOUT=30000 ab wait --fn "!!document.querySelector('$TA') && !!document.querySelector('$BTN')" >/dev/null 2>&1 && return 0
  done
  echo "FAIL could not open $BASE_URL/suggestions after 3 tries, the composer never appeared (stderr in $EVERR.open: $(tail -n 1 "$EVERR.open" 2>/dev/null))"
  exit 1
}

# In-page helpers. `wrap()` installs the fetch wrapper once: it records every POST to /api/suggestions (time, text, image
# count) in window.__posts and answers the next one with window.__force when that is set (one shot). `send(text, png)`
# types the note like a reader, optionally pastes a PNG, then presses Enter. Before the keydown a MutationObserver on the
# log stores performance.now() in __t1 when its text first holds "Logged to suggestions.md"; the capture keydown listener
# stores __t0, and a second observer returns the new entry's first receipt caption, read in the mutation that adds it.
LIB='const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const ta = () => document.querySelector("main textarea");
const log = () => document.querySelector("[role=log]");
const entries = () => [...document.querySelectorAll("[data-entry]")];
const slot = (e) => e.querySelector("[role=status]");
const png = () => new Promise((res) => { const c = document.createElement("canvas"); c.width = 160; c.height = 120; const x = c.getContext("2d"); x.fillStyle = "#8a8a8a"; x.fillRect(0, 0, 160, 120); c.toBlob((b) => res(new File([b], "note.png", { type: "image/png" })), "image/png"); });
const wrap = () => {
  if (window.__posts) return;
  window.__posts = []; window.__force = null;
  const real = window.fetch;
  window.fetch = (url, init) => {
    if (!String(url).includes("/api/suggestions")) return real(url, init);
    const body = init && init.body;
    window.__posts.push({ t: performance.now(), text: body && body.get ? body.get("text") : "", images: body && body.getAll ? body.getAll("image").length : 0 });
    const f = window.__force; window.__force = null;
    if (f === "500") return Promise.resolve(new Response(JSON.stringify({ ok: false, reason: "the disk is full" }), { status: 500 }));
    if (f === "404") return Promise.resolve(new Response(null, { status: 404 }));
    const d = window.__delay; window.__delay = 0;
    return real(url, init).then(async (r) => { if (d) await new Promise((res) => setTimeout(res, d)); const j = r.json.bind(r); r.json = () => j().then((v) => { window.__tResp = performance.now(); return v; }); return r; });
  };
};
const send = async (text, withPng) => {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
  set.call(ta(), text); ta().dispatchEvent(new Event("input", { bubbles: true }));
  if (withPng) { const dt = new DataTransfer(); dt.items.add(await png()); ta().dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); for (let i = 0; i < 30 && !document.querySelector("[data-prompt-input] img"); i++) await frame(); }
  for (let i = 0; i < 30 && document.querySelector("[data-liquid-button]").disabled; i++) await frame();
  window.__t0 = 0; window.__t1 = 0;
  new MutationObserver((_, o) => { if (log().textContent.includes("Logged to suggestions.md")) { window.__t1 = performance.now(); o.disconnect(); } }).observe(log(), { subtree: true, childList: true, characterData: true });
  const before = entries().length;
  // The first caption of the new entry is read in the mutation that adds it, not in a frame after the keydown: the server can
  // fill the blanks within one frame of the stub (20 to 50ms), so a single rAF read raced the answer (#232). 30s cap, the dev server stalled a write for 7s once.
  const seen = new Promise((res) => {
    const give = (o, last, fig) => { o.disconnect(); res({ fig: !!fig, caption: fig ? fig.querySelector("figcaption").textContent : "", status: last ? last.dataset.status : "" }); };
    const o = new MutationObserver(() => { const last = entries()[before], fig = last && last.querySelector("figure"); if (fig) give(o, last, fig); });
    o.observe(log(), { subtree: true, childList: true, characterData: true });
    setTimeout(() => give(o, entries()[before], null), 30000);
    ta().addEventListener("keydown", () => { window.__t0 = performance.now(); }, { capture: true, once: true });
  });
  ta().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
  return seen;
};
const until = async (fn, ms = 30000) => { const t0 = performance.now(); while (performance.now() - t0 < ms && !fn()) await frame(); return fn(); };
const newest = () => entries().pop();
const capOf = (e) => (e.querySelector("figcaption") || {}).textContent || "";
const slotOf = (e) => slot(e) || document.createElement("div");
const inside = (el) => { // the focus ring box (border box grown by outline width + offset) lies inside every clipping ancestor
  const s = getComputedStyle(el), r = el.getBoundingClientRect(), g = parseFloat(s.outlineOffset) + parseFloat(s.outlineWidth);
  const c = { l: -Infinity, t: -Infinity, r: Infinity, b: Infinity };
  for (let p = el.parentElement; p; p = p.parentElement) { const ps = getComputedStyle(p); if (ps.overflowX === "visible" && ps.overflowY === "visible") continue; const q = p.getBoundingClientRect(); c.l = Math.max(c.l, q.left + p.clientLeft); c.t = Math.max(c.t, q.top + p.clientTop); c.r = Math.min(c.r, q.left + p.clientLeft + p.clientWidth); c.b = Math.min(c.b, q.top + p.clientTop + p.clientHeight); }
  return `l=${r.left - g >= c.l};r=${r.right + g <= c.r};t=${r.top - g >= c.t};b=${r.bottom + g <= c.b}`;
};'
LIB="$LIB
const RUN = '$RUN';" # the retried note's text is unique per run, so a rerun on one notes folder counts only its own line (issue 355)
evl() { { printf '%s\n' "$LIB"; cat; } | ev; }

# Try again by keyboard on the newest failed entry (focus the button, Enter), then the slot that takes focus must show its
# whole focus ring: on all four sides it lies inside every clipping ancestor, not cut at the thread column's edge (#231).
ring_check() { # ring_check <label>
  evl <<'JS' >/dev/null
newest().querySelector("[role=status] button").focus(); return "focused"
JS
  ab press Enter >/dev/null 2>&1
  got="$(evl <<'JS'
await until(() => newest().dataset.status === "saved");
const s = slot(newest()), cs = getComputedStyle(s);
return `focus=${document.activeElement === s};vis=${s.matches(":focus-visible")};width=${cs.outlineWidth};${inside(s)}`
JS
)"
  check "$1 the slot holds focus with a visible 2px ring" "got $got" eq "$(kv focus)|$(kv vis)|$(kv width)" "true|true|2px"
  check "$1 the focus ring is inside the column on all four sides" "got $got" eq "$(kv l)|$(kv r)|$(kv t)|$(kv b)" "true|true|true|true"
}

# Warm-up: one throwaway note, so next dev compiles the writer too (an empty POST answers 400 before it and the first real
# note took 5s cold, which failed the 375 saved line, issue 301). It lands in suggestions.md ahead of every check.
curl -s -m 60 -o /dev/null -X POST -F text=warm-up "$BASE_URL/api/suggestions"

# --- AC-1 + Doherty: the entry first shows the receipt with empty blanks, then fills within 400ms ------------
fresh 1440 900
got="$(evl <<'JS'
wrap();
window.__delay = 600;
const first = await send("hello there friend", true);
const ok = await until(() => newest().dataset.status === "saved");
const cap = capOf(newest());
const sticker = newest().querySelector("[data-qsl=sticker]");
return `fig=${first.fig};pending=${first.caption.includes("Saving to suggestions.md")};noRcvd=${!first.caption.includes("Rcvd")};saved=${ok};dt=${Math.round(window.__t1 - window.__t0 - (window.__tResp - window.__posts[window.__posts.length - 1].t))};t1=${window.__t1 > 0};cap=${cap};sticker=${sticker ? sticker.getAttribute("href") : ""}`
JS
)"
check "AC-1 the entry first shows a receipt figure, caption Saving to suggestions.md" "got $got" eq "$(kv fig)|$(kv pending)" "true|true"
check "AC-1 empty blanks in that first caption (a receipt, and no Rcvd value yet)" "got $got" eq "$(kv fig)|$(kv noRcvd)" "true|true"
check "AC-1 the entry turns saved" "got $got" eq "$(kv saved)" true
check "Doherty: the page adds < 400ms to the server's 600ms answer (keydown to fill, minus the fetch)" "got $got" awk -v t1="$(kv t1)" -v dt="$(kv dt)" 'BEGIN{exit !(t1=="true" && dt>=0 && dt<400)}'
CAP="$(kv cap)"
RCVD="$(printf '%s' "$CAP" | sed -n 's/.*Rcvd \([0-9-]* [0-9:]*\).*/\1/p')"
check "AC-1 caption fills Rcvd date-time, Words 3, Images 1" "caption $CAP" eq "$(printf '%s' "$CAP" | grep -cE 'Rcvd [0-9]{4}-[0-9]{2}-[0-9]{2} [0-9]{2}:[0-9]{2} · Words 3 · Images 1 · Logged to suggestions.md')" 1
MM="${RCVD:14:2}"
WANT=$(printf 'nice yay sweet wow' | awk -v m="$((10#${MM:-0}))" '{print $((m % 4) + 1)}')
check "AC-1 sticker is /stickers/<id>-56@2x.webp with id by minute % 4" "sticker $(kv sticker) want $WANT" eq "$(kv sticker)" "/stickers/$WANT-56@2x.webp"
check "AC-1 the call sign is the local day of the submit" "caption $CAP" eq "$(printf '%s' "$CAP" | grep -c "^SUG $(date +%m%d) ")" 1

# --- AC-2: the receipt's Rcvd is the heading the server wrote -----------------------------------------------------------
HEAD="$(grep '^## ' "$NOTES" 2>/dev/null | tail -1 | sed 's/^## //' | tr -d '\r')"
check "AC-2 last ## heading in suggestions.md equals the Rcvd value" "heading '$HEAD' rcvd '$RCVD'" eq "$HEAD" "$RCVD"

# --- AC-4: the saved slot holds the receipt and nothing else ------------------------------------------------------------
got="$(evl <<'JS'
const s = slotOf(newest()), c = s.cloneNode(true), figs = c.querySelectorAll("figure").length;
const f = c.querySelector("figure"); if (f) f.remove();
return `figs=${figs};outside=${c.textContent.trim().length};stream=${document.querySelectorAll("[data-streaming]").length};caret=${s.querySelectorAll("[class*=caret]").length};btns=${s.querySelectorAll("button").length};role=${s.getAttribute("role")}`
JS
)"
check "AC-4 one receipt figure, and no text outside it" "got $got" eq "$(kv figs)|$(kv outside)" "1|0"
check "AC-4 no data-streaming, no caret, no button in a saved slot; role=status" "got $got" eq "$(kv stream)|$(kv caret)|$(kv btns)|$(kv role)" "0|0|0|status"
ab screenshot "$SHOTS_DIR/response-saved-1440.png" >/dev/null 2>&1

# --- AC-3: a forced 500 -> NOT LOGGED, the reason, Try again; the retry resends the same text once -----------------------
got="$(evl <<'JS'
window.__force = "500";
await send("retry me please " + RUN, false);
await until(() => newest().dataset.status === "failed");
const s = slotOf(newest()), b = s.querySelector("button"), r = b ? b.getBoundingClientRect() : { width: 0, height: 0 };
return `status=${newest().dataset.status};cap=${capOf(newest())};text=${s.textContent};btn=${b ? b.textContent.trim() : ""};w=${Math.round(r.width)};h=${Math.round(r.height)};type=${b ? b.type : ""}`
JS
)"
check "AC-3 forced 500: entry data-status=failed" "got $got" eq "$(kv status)" failed
check "AC-3 caption has Rcvd NOT LOGGED" "got $got" eq "$(kv cap | grep -c 'Rcvd NOT LOGGED')" 1
check "AC-3 slot reads Not saved: the disk is full." "got $got" eq "$(kv text | grep -c 'Not saved: the disk is full\.')" 1
check "AC-3 Try again is a native button, at least 44 x 44" "got $got" awk -v w="$(kv w)" -v h="$(kv h)" -v b="$(kv btn)" -v t="$(kv type)" 'BEGIN{exit !(b=="Try again" && t=="button" && w>=44 && h>=44)}'
ab screenshot "$SHOTS_DIR/response-failed-1440.png" >/dev/null 2>&1
ab click "[data-entry]:last-child [role=status] button" >/dev/null 2>&1
got="$(evl <<'JS'
await until(() => newest().dataset.status === "saved");
const p = window.__posts, a = document.activeElement;
return `status=${newest().dataset.status};n=${p.length};same=${p.length >= 2 && p[p.length - 1].text === p[p.length - 2].text && p[p.length - 1].text === "retry me please " + RUN};focus=${!!slot(newest()) && (a === slot(newest()) || slot(newest()).contains(a))};cap=${capOf(newest())}`
JS
)"
check "AC-3 Try again resends the same text, the entry turns saved" "got $got" eq "$(kv status)|$(kv same)" "saved|true"
check "AC-3 after the press focus is in the response slot, not lost" "got $got" eq "$(kv focus)" true
check "AC-3 retried receipt reads Logged to suggestions.md" "got $got" eq "$(kv cap | grep -c 'Logged to suggestions.md')" 1
check "AC-3 suggestions.md holds the retried text exactly once" "file $NOTES" eq "$(grep -cF "retry me please $RUN" "$NOTES" 2>/dev/null)" 1
got="$(evl <<'JS'
window.__force = "404";
await send("not found note", false);
await until(() => newest().dataset.status === "failed");
return `status=${newest().dataset.status};text=${slotOf(newest()).textContent}`
JS
)"
check "AC-3 an empty 404 reads Not saved: the server answered 404." "got $got" eq "$(kv text | grep -c 'Not saved: the server answered 404\.')" 1
ring_check "#231 1440"

# --- 375: both states, for the shots and the tall layout -----------------------------------------------------------------
fresh 375 812
got="$(evl <<'JS'
wrap();
await send("phone note", true);
await until(() => newest().dataset.status === "saved");
const d = document.documentElement;
return `saved=${newest().dataset.status};hscroll=${d.scrollWidth > innerWidth}`
JS
)"
check "375 saved receipt: no horizontal scroll" "got $got" eq "$(kv saved)|$(kv hscroll)" "saved|false"
ab screenshot "$SHOTS_DIR/response-saved-375.png" >/dev/null 2>&1
got="$(evl <<'JS'
window.__force = "500";
await send("phone failure", false);
await until(() => newest().dataset.status === "failed");
const b = slotOf(newest()).querySelector("button"), r = b ? b.getBoundingClientRect() : { width: 0, height: 0 };
return `h=${Math.round(r.height)};w=${Math.round(r.width)};hscroll=${document.documentElement.scrollWidth > innerWidth}`
JS
)"
check "375 failed slot: Try again >= 44px, no horizontal scroll" "got $got" awk -v w="$(kv w)" -v h="$(kv h)" -v s="$(kv hscroll)" 'BEGIN{exit !(w>=44 && h>=44 && s=="false")}'
ring_check "#231 375"
ab screenshot "$SHOTS_DIR/response-failed-375.png" >/dev/null 2>&1

exit "$failed"
