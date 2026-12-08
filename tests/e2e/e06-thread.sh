#!/usr/bin/env bash
# E06 thread (#77). Part [a]: first visit shows the hello empty state inside one role=log thread (AC-1); the composer, the
# Liquid button and the log share the page (AC-3); a send is in the DOM one frame after the keydown, newest last, and inside
# the log's visible box in that same frame, with no "Jump to latest" flash (AC-2, Doherty); a long thread scrolls inside a
# bounded log above the composer and a send pins to the newest entry even after the reader scrolled up (pinKey); the entry
# turns saved and suggestions.md holds the notes; a refused, a 404 and an unreachable POST each mark the entry failed.
# Part [b]: a message holds 56px thumbnails, a <time> and one 44px Copy action; it rises (transform only) without a
# scrollbar flash; the gray 44px "Jump to latest" pill moves focus to the newest entry; reduced motion: no rise and an
# instant jump; Shift+Tab from the composer reaches the newest Copy; on a touch device Copy shows without hover.
# Long unbroken note (fix round r1): a URL and a 100-char word wrap inside the log at 1280 and 375, no horizontal scroll.
# Needs a dev server with the flag on and a fresh notes folder, on the worktree's own port:
#   rm -rf scratch/e06-thread && ENABLE_SUGGESTIONS=1 SUGGESTIONS_DIR=scratch/e06-thread npx next dev -p 3102
#   BASE_URL=http://localhost:3102 bash tests/e2e/e06-thread.sh
# Env: BASE_URL (default http://localhost:3102), SUGGESTIONS_DIR (default scratch/e06-thread, as the server's),
# SHOTS_DIR (default results/e06/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3102}"
NOTES="${SUGGESTIONS_DIR:-scratch/e06-thread}/suggestions.md"
SHOTS_DIR="${SHOTS_DIR:-results/e06/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e06-thread-$$)"
TA="main textarea"
BTN="[data-liquid-button]"
export AGENT_BROWSER_DEFAULT_TIMEOUT="${AGENT_BROWSER_DEFAULT_TIMEOUT:-6000}"
failed=0
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { { printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
kv() { printf '%s' "$got" | tr ';' '\n' | awk -F= -v k="$1" '$1==k{print substr($0, length(k)+2)}'; }
trap 'agent-browser --session "$SESSION" close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <width> <height>: a new /suggestions load at that size, waiting for the composer
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$1" "$2" >/dev/null 2>&1
  ab set media light >/dev/null 2>&1
  ab open "$BASE_URL/suggestions" >/dev/null 2>&1 || ab open "$BASE_URL/suggestions" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait --fn "!!document.querySelector('$TA') && !!document.querySelector('$BTN')" >/dev/null 2>&1
}

# In-page helpers. `send(text, png)` types the note like a reader (native setter + input event, so React's controlled
# value follows), optionally pastes a PNG drawn on a canvas, then presses Enter; a capture keydown listener schedules one
# rAF that reads the thread in the frame after the keydown. `scroller` is the log's scrolling box (overflow-y auto).
LIB='const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const ta = () => document.querySelector("main textarea");
const log = () => document.querySelector("[role=log]");
const scroller = () => [...log().querySelectorAll("*")].find((e) => getComputedStyle(e).overflowY === "auto");
const entries = () => [...document.querySelectorAll("[data-entry]")];
const inView = (el) => { const b = el.getBoundingClientRect(), s = scroller().getBoundingClientRect(); return b.top >= s.top - 0.5 && b.bottom <= s.bottom + 0.5; };
const png = () => new Promise((res) => { const c = document.createElement("canvas"); c.width = 160; c.height = 120; const x = c.getContext("2d"); x.fillStyle = "#8a8a8a"; x.fillRect(0, 0, 160, 120); c.toBlob((b) => res(new File([b], "note.png", { type: "image/png" })), "image/png"); });
const watchPill = () => { window.__pill = false; new MutationObserver(() => { if (document.querySelector("button[aria-label=\"Jump to latest\"]")) window.__pill = true; }).observe(log(), { childList: true, subtree: true }); };
const send = async (text, withPng) => {
  const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
  set.call(ta(), text); ta().dispatchEvent(new Event("input", { bubbles: true }));
  if (withPng) { const dt = new DataTransfer(); dt.items.add(await png()); ta().dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })); for (let i = 0; i < 30 && !document.querySelector("[data-prompt-input] img"); i++) await frame(); }
  for (let i = 0; i < 30 && document.querySelector("[data-liquid-button]").disabled; i++) await frame();
  const before = entries().length;
  const seen = new Promise((res) => ta().addEventListener("keydown", () => requestAnimationFrame(() => { const all = entries(), last = all[all.length - 1]; const anims = last ? last.getAnimations({ subtree: true }).filter((a) => a.playState === "running") : [];
const keys = (prop) => anims.filter((a) => a.effect.getKeyframes().some((k) => prop in k)).length;
res({ added: all.length - before, empty: !!document.querySelector("[data-empty=thread]"), last: last ? last.textContent : "", inView: last ? inView(last) : false, rise: keys("transform"), fade: keys("opacity"), over: scroller().scrollHeight - scroller().clientHeight }); }), { capture: true, once: true }));
  ta().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
  return seen;
};'
evl() { { printf '%s\n' "$LIB"; cat; } | ev; }

# --- AC-1: first visit, flag on -> the hello sticker at 120px (layout box: its tilt widens the rect), the exact line ---
fresh 1440 900
got="$(evl <<'JS'
const e = document.querySelector("[data-empty=thread]"), l = log();
const img = e && e.querySelector("img");
return `log=${document.querySelectorAll("[role=log]").length};inlog=${!!(e && l && l.contains(e))};w=${img ? img.offsetWidth : 0};line=${e ? e.textContent.trim() : ""};live=${l ? l.getAttribute("aria-live") : ""};label=${l ? l.getAttribute("aria-label") : ""}`
JS
)"
check "AC-1 one role=log thread, polite, labelled" "got $got" eq "$(kv log)|$(kv live)|$(kv label)" "1|polite|Suggestions sent this session"
check "AC-1 empty state sits inside the log" "got $got" eq "$(kv inlog)" true
check "AC-1 hello sticker is 120px wide" "got $got" eq "$(kv w)" 120
check "AC-1 the empty line is exact" "got $got" eq "$(kv line)" "Nothing logged yet. Write what you want to change."

# --- AC-3: the composer, the Liquid button and the log are on the same page; the thread sits above the composer --------
got="$(ev 'const c = document.querySelector("'"$TA"'").closest("[data-prompt-input]"), l = document.querySelector("[role=log]"); return `ta=${document.querySelectorAll("'"$TA"'").length};btn=${document.querySelectorAll("'"$BTN"'").length};log=${document.querySelectorAll("[role=log]").length};above=${!!(c && l && l.getBoundingClientRect().bottom <= c.getBoundingClientRect().top)}`')"
check "AC-3 textarea, Liquid button and log each present once" "got $got" eq "$(kv ta)|$(kv btn)|$(kv log)" "1|1|1"
check "AC-3 the thread sits above the composer" "got $got" eq "$(kv above)" true

# --- AC-2 + Doherty: in the frame after the keydown the entry is there, newest last, in view; the pill never flashes -----
got="$(evl <<'JS'
watchPill();
const a = await send("first note", true);
const b = await send("second note", false);
return `a_added=${a.added};a_empty=${a.empty};a_view=${a.inView};b_added=${b.added};b_last=${b.last.includes("second note")};b_view=${b.inView};count=${entries().length}`
JS
)"
check "AC-2 first send: one entry in the next frame, empty state gone" "got $got" eq "$(kv a_added)|$(kv a_empty)" "1|false"
check "AC-2 first send: the entry is inside the log's visible box in that frame" "got $got" eq "$(kv a_view)" true
check "AC-2 second send: newest last, two entries" "got $got" eq "$(kv b_added)|$(kv b_last)|$(kv count)" "1|true|2"
check "AC-2 second send: the entry is inside the log's visible box in that frame" "got $got" eq "$(kv b_view)" true
got="$(ev 'return `pill=${window.__pill};count=${document.querySelectorAll("[data-entry]").length}`')"
check "AC-2 no Jump to latest pill on either send" "got $got" eq "$(kv pill)|$(kv count)" "false|2"

# --- Saved: within 2 s the newest entry is saved and suggestions.md holds both notes -------------------------------------
got="$(evl <<'JS'
const t0 = performance.now();
while (performance.now() - t0 < 2000 && entries().some((e) => e.dataset.status !== "saved")) await frame();
return `statuses=${entries().map((e) => e.dataset.status).join(",")}`
JS
)"
check "saved: both entries are saved within 2 s" "got $got" eq "$(kv statuses)" "saved,saved"
check "saved: suggestions.md holds both notes (the client really posted)" "file $NOTES" eq "$(grep -c -e 'first note' -e 'second note' "$NOTES" 2>/dev/null)" 2

# --- Failed: a refusal, a 404 with an empty body and an unreachable server each mark that entry failed ------------------
got="$(evl <<'JS'
const real = window.fetch;
const answers = [() => Promise.resolve(new Response(JSON.stringify({ ok: false, reason: "test" }), { status: 500 })), () => Promise.resolve(new Response(null, { status: 404 })), () => Promise.reject(new TypeError("Failed to fetch"))];
const out = [];
for (const answer of answers) {
  window.fetch = (url, init) => (String(url).includes("/api/suggestions") ? answer() : real(url, init));
  await send(`failing note ${out.length + 1}`, false);
  const last = entries()[entries().length - 1];
  const t0 = performance.now();
  while (performance.now() - t0 < 2000 && last.dataset.status === "saving") await frame();
  out.push(last.dataset.status);
}
window.fetch = real;
return `failed=${out.join(",")}`
JS
)"
check "failed: 500 refusal, empty 404 and network error each give data-status=failed" "got $got" eq "$(kv failed)" "failed,failed,failed"

# --- Long thread: bounded log that scrolls, composer not overlapped, every send in view in its frame, pinKey ------------
fresh 1440 900
got="$(evl <<'JS'
watchPill();
let allInView = true;
for (let i = 1; i <= 14; i++) { const r = await send(`long note ${i}\nsecond line`, false); if (r.added !== 1 || !r.inView) allInView = false; }
const s = scroller(), l = log().getBoundingClientRect(), c = ta().closest("[data-prompt-input]").getBoundingClientRect();
return `scrolls=${s.scrollHeight > s.clientHeight};h=${Math.round(l.height)};clear=${c.top >= l.bottom - 0.5};view=${allInView};pill=${window.__pill}`
JS
)"
check "long thread: the log scrolls (scrollHeight > clientHeight)" "got $got" eq "$(kv scrolls)" true
check "long thread: the log box is at most 560px tall" "got $got" awk -v h="$(kv h)" 'BEGIN{exit !(h!="" && h<=560)}'
check "long thread: the composer sits below the log, not overlapped" "got $got" eq "$(kv clear)" true
check "AC-2 long thread: each of 14 sends is in view in the frame after its keydown" "got $got" eq "$(kv view)" true
check "long thread: no Jump to latest pill while sending" "got $got" eq "$(kv pill)" false
ab screenshot "$SHOTS_DIR/thread-long-1440.png" >/dev/null 2>&1
got="$(evl <<'JS'
const s = scroller();
s.scrollTop = 0;
s.dispatchEvent(new Event("scroll"));
await frame(); await frame();
const r = await send("after scrolling up", false);
return `view=${r.inView};last=${r.last.includes("after scrolling up")}`
JS
)"
check "pinKey: after scrolling up, a send shows the new entry in view" "got $got" eq "$(kv view)|$(kv last)" "true|true"

# --- [b] pill: gray, 44px hit area, a click lands on the newest entry and focuses it ------------------------------------
PILL='button[aria-label="Jump to latest"]'
got="$(evl <<'JS'
const s = scroller();
s.scrollTop = 0; s.dispatchEvent(new Event("scroll"));
for (let i = 0; i < 60 && !document.querySelector("button[aria-label=\"Jump to latest\"]"); i++) await frame();
const p = document.querySelector("button[aria-label=\"Jump to latest\"]");
if (!p) return "pill=false";
for (let i = 0; i < 60 && p.getBoundingClientRect().height < 44; i++) await frame(); // its enter scales from 0.96
const tone = (v) => { const d = document.createElement("div"); d.style.color = `var(${v})`; document.body.append(d); const c = getComputedStyle(d).color; d.remove(); return c; };
const r = p.getBoundingClientRect(), cs = getComputedStyle(p.querySelector("span") || p); // the 28px pill inside the 44px hit area
return `pill=true;w=${Math.round(r.width)};h=${Math.round(r.height)};bg=${cs.backgroundColor === tone("--g2")};fg=${cs.color === tone("--g12")};shadow=${cs.boxShadow}`
JS
)"
check "[b] pill appears after scrolling up" "got $got" eq "$(kv pill)" true
check "[b] pill hit area is at least 44x44" "got $got" awk -v w="$(kv w)" -v h="$(kv h)" 'BEGIN{exit !(w>=44 && h>=44)}'
check "[b] pill is gray-2 on gray-12 with no shadow" "got $got" eq "$(kv bg)|$(kv fg)|$(kv shadow)" "true|true|none"
ab click "$PILL" >/dev/null 2>&1
ab wait --fn "!!document.activeElement && document.activeElement.matches('[data-entry]:last-child')" >/dev/null 2>&1
got="$(evl <<'JS'
const s = scroller();
return `focus=${document.activeElement.matches("[data-entry]:last-child")};bottom=${s.scrollHeight - s.scrollTop - s.clientHeight <= 1}`
JS
)"
check "[b] Jump to latest lands at the bottom and focuses the newest entry" "got $got" eq "$(kv focus)|$(kv bottom)" "true|true"

# --- [b] message: thumbnails, <time>, Copy only at 44px, transform-only rise, no scrollbar flash; keyboard -------------
fresh 1440 900
got="$(evl <<'JS'
const a = await send("thumb note", true);
const b = await send("second note", false);
const e = entries()[0], img = e.querySelector("img"), t = e.querySelector("time"), btns = [...e.querySelectorAll("button")];
const br = btns[0] ? btns[0].getBoundingClientRect() : { width: 0, height: 0 };
return `imgs=${e.querySelectorAll("img").length};iw=${img ? img.offsetWidth : 0};ih=${img ? img.offsetHeight : 0};alt=${img ? img.alt : ""};dt=${t ? !isNaN(Date.parse(t.dateTime)) : false};hm=${t ? /^\d\d:\d\d$/.test(t.textContent) : false};btns=${btns.length};label=${btns[0] ? btns[0].getAttribute("aria-label") : ""};bw=${Math.round(br.width)};bh=${Math.round(br.height)};rise=${a.rise}${b.rise};fade=${a.fade}${b.fade};over=${a.over}`
JS
)"
check "[b] a pasted image shows as one 56px thumbnail, alt Attached image 1" "got $got" eq "$(kv imgs)|$(kv iw)|$(kv ih)|$(kv alt)" "1|56|56|Attached image 1"
check "[b] the time is a <time> with a datetime, shown HH:mm" "got $got" eq "$(kv dt)|$(kv hm)" "true|true"
check "[b] one action, Copy, with a 44x44 hit area" "got $got" eq "$(kv btns)|$(kv label)|$(kv bw)|$(kv bh)" "1|Copy|44|44"
check "[b] each new message rises (a running transform animation), no opacity animation" "got $got" eq "$(kv rise)|$(kv fade)" "11|00"
check "[b] the rise does not overflow a short thread (no scrollbar flash)" "got $got" awk -v o="$(kv over)" 'BEGIN{exit !(o!="" && o<=1)}'
ev 'const t0 = performance.now(); while (performance.now() - t0 < 2000 && [...document.querySelectorAll("[data-entry]")].some((e) => e.dataset.status !== "saved")) await new Promise((r) => requestAnimationFrame(r)); return 1' >/dev/null
ab screenshot "$SHOTS_DIR/thread-ours-1440.png" >/dev/null 2>&1
ab focus "$TA" >/dev/null 2>&1
ab press Shift+Tab >/dev/null 2>&1
got="$(ev 'const a = document.activeElement, all = document.querySelectorAll("[data-entry]"); return `label=${a.getAttribute("aria-label")};newest=${all[all.length - 1].contains(a)}`')"
check "[b] Shift+Tab from the composer lands on the newest message's Copy" "got $got" eq "$(kv label)|$(kv newest)" "Copy|true"

# --- [b] reduced motion: no rise, and Jump to latest scrolls instantly --------------------------------------------------
ab open about:blank >/dev/null 2>&1
ab set media light reduced-motion >/dev/null 2>&1
ab open "$BASE_URL/suggestions" >/dev/null 2>&1
ab wait --fn "!!document.querySelector('$TA') && !!document.querySelector('$BTN')" >/dev/null 2>&1
got="$(evl <<'JS'
let rise = 0;
for (let i = 1; i <= 14; i++) { const r = await send(`calm note ${i}\nsecond line`, false); rise += r.rise; }
const s = scroller();
s.scrollTop = 0; s.dispatchEvent(new Event("scroll"));
for (let i = 0; i < 60 && !document.querySelector("button[aria-label=\"Jump to latest\"]"); i++) await frame();
const p = document.querySelector("button[aria-label=\"Jump to latest\"]");
if (p) p.click();
await frame();
return `reduced=${matchMedia("(prefers-reduced-motion: reduce)").matches};rise=${rise};pill=${!!p};instant=${s.scrollHeight - s.scrollTop - s.clientHeight <= 1}`
JS
)"
check "[b] reduced motion: no new message has a running transform animation" "got $got" eq "$(kv reduced)|$(kv rise)" "true|0"
check "[b] reduced motion: Jump to latest is at the bottom one frame after the click" "got $got" eq "$(kv pill)|$(kv instant)" "true|true"

# --- Long unbroken note (a URL, a 100-char word): the bubble wraps inside the log, no horizontal scroll ------------------
for size in "1280 800" "375 812"; do
  fresh $size
  got="$(evl <<'JS'
await send("see https://example.com/a/very/long/path/that/keeps/going/and/going/without/a/single/space/to/break/on/0123456789 thanks", false);
await send("x".repeat(100), false);
const l = log().getBoundingClientRect(), s = scroller();
const out = entries().filter((e) => { const b = e.querySelector("p").parentElement.getBoundingClientRect(); return b.left < l.left - 0.5 || b.right > l.right + 0.5; });
return `n=${entries().length};out=${out.length};hscroll=${s.scrollWidth > s.clientWidth || document.documentElement.scrollWidth > innerWidth}`
JS
)"
  check "long unbroken note at ${size% *}: both bubbles inside the log, no horizontal scroll" "got $got" eq "$(kv n)|$(kv out)|$(kv hscroll)" "2|0|false"
done
ab screenshot "$SHOTS_DIR/thread-long-word-375.png" >/dev/null 2>&1

# --- [b] touch (phone, 393 wide: agent-browser has no 375 touch device and `set viewport` drops touch): Copy shows ----------------------------------------------------------------------
ab open about:blank >/dev/null 2>&1
ab set device "iPhone 15" >/dev/null 2>&1
ab set media light >/dev/null 2>&1
ab open "$BASE_URL/suggestions" >/dev/null 2>&1
ab wait --fn "!!document.querySelector('$TA') && !!document.querySelector('$BTN')" >/dev/null 2>&1
got="$(evl <<'JS'
await send("touch note", true);
const c = entries()[0].querySelector("button[aria-label=Copy]");
const t0 = performance.now();
while (performance.now() - t0 < 1000 && c && getComputedStyle(c).opacity !== "1") await frame();
return `touch=${matchMedia("(hover: none)").matches};op=${c ? getComputedStyle(c).opacity : ""};w=${innerWidth}`
JS
)"
check "[b] touch on a phone: Copy is visible without hover" "got $got" eq "$(kv touch)|$(kv op)|$(kv w)" "true|1|393"
ab set viewport 375 812 >/dev/null 2>&1
ab screenshot "$SHOTS_DIR/thread-ours-375.png" >/dev/null 2>&1

exit "$failed"
