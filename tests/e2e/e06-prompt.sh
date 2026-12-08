#!/usr/bin/env bash
# E06 prompt input (#76). Part [a]: the Liquid submit button is disabled while the note is empty (AC-1); Enter submits and
# clears in the same frame, Shift+Enter adds a line (AC-4); click, Enter on the button and a tap each submit (AC-5); the
# box grows to 6 lines then scrolls; the button is >= 44px, inside the composer, and the only submit (Fitts, Von Restorff);
# the ink is one 400ms tween with no overshoot and no breathing, press is 0.97 with a one-off gray ring that touch skips,
# disabled is gray-9, the focus ring is the site ring in both themes. Until #77 a submit is "the input cleared".
# Part [b]: a pasted and a dropped image land as thumbnails beside the text, an image alone enables the button (AC-2); a
# 6 MiB image, a wrong type and a fifth image are refused under the input with the text kept (AC-3); attach and remove are
# >= 44px, Tab order and focus after remove; reduced motion; submit revokes the thumbnail URLs; side-by-side Liquid shots.
# Needs a dev server with the flag on, on the worktree's own port:
#   ENABLE_SUGGESTIONS=1 npx next dev -p 3102
#   BASE_URL=http://localhost:3102 bash tests/e2e/e06-prompt.sh
# Env: BASE_URL (default http://localhost:3102), SHOTS_DIR (default results/e06/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3102}"
SHOTS_DIR="${SHOTS_DIR:-results/e06/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e06-prompt-$$)"
TOUCH_SESSION="$SESSION-touch"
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
same() { [ -n "$1" ] && [ "$1" = "$2" ]; } # two non-empty equal values: a probe that returned nothing must not pass
le() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a<=b && a!="")}'; }
ge() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a>=b && a!="")}'; }
kv() { printf '%s' "$got" | tr ';' '\n' | awk -F= -v k="$1" '$1==k{print substr($0, length(k)+2)}'; }
trap 'agent-browser --session "$SESSION" close >/dev/null 2>&1 || true; agent-browser --session "$TOUCH_SESSION" close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <width> <height> [reduced|dark]: a new /suggestions load at that size, waiting for the textarea
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$1" "$2" >/dev/null 2>&1
  case "${3:-}" in
    reduced) ab set media light reduced-motion >/dev/null 2>&1 ;;
    dark) ab set media dark >/dev/null 2>&1 ;;
    *) ab set media light >/dev/null 2>&1 ;;
  esac
  ab open "$BASE_URL/suggestions" >/dev/null 2>&1 || ab open "$BASE_URL/suggestions" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait --fn "!!document.querySelector('$TA') && !!document.querySelector('$BTN')" >/dev/null 2>&1
}
value() { ev "return document.querySelector('$TA').value.replace(/\n/g, '~')"; }
disabled() { ev "return document.querySelector('$BTN').disabled"; }
wait_value() { ab wait --fn "document.querySelector('$TA').value === '$1'" >/dev/null 2>&1; }
type_note() { ab fill "$TA" "$1" >/dev/null 2>&1; ab wait --fn "document.querySelector('$BTN').disabled === false" >/dev/null 2>&1; }

# A colour token resolved to rgb by a probe element, so the checks never hard-code a hex.
TOKEN='const tok = (n) => { const p = document.createElement("i"); p.style.color = `var(${n})`; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };'

# Fixtures are built in the page: a small real PNG drawn on a canvas (so the thumbnail shows), and byte blobs for sizes.
MK='const mk = (name, color) => new Promise((res) => { const c = document.createElement("canvas"); c.width = 160; c.height = 120; const x = c.getContext("2d"); const g = x.createLinearGradient(0, 0, 160, 120); g.addColorStop(0, color); g.addColorStop(1, "#ffffff"); x.fillStyle = g; x.fillRect(0, 0, 160, 120); c.toBlob((b) => res(new File([b], name, { type: "image/png" })), "image/png"); }); const big = (name, bytes) => { const u = new Uint8Array(bytes); u.set([137, 80, 78, 71, 13, 10, 26, 10]); return new File([u], name, { type: "image/png" }); }; const choose = (files) => { const dt = new DataTransfer(); files.forEach((f) => dt.items.add(f)); const input = document.querySelector("input[type=file]"); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true })); };'
evm() { { printf '%s\n%s\n' "$MK" "$TOKEN"; cat; } | ev; }
COMPOSER='document.querySelector("'"$TA"'").closest("[data-prompt-input]")'
wait_thumbs() { ab wait --fn "$COMPOSER.querySelectorAll('img').length === $1" >/dev/null 2>&1; }
thumbs() { ev "return $COMPOSER.querySelectorAll('img').length"; }
status() { ev "const p = $COMPOSER.nextElementSibling; return p && p.getAttribute('role') === 'status' ? p.textContent : 'NO-STATUS'"; }
wait_status() { ab wait --fn "($COMPOSER.nextElementSibling || {}).textContent === '$1'" >/dev/null 2>&1; }
active() { ev "const a = document.activeElement; return a.matches('$TA') ? 'textarea' : a.matches('$BTN') ? 'send' : a.matches('button[aria-label^=Remove]') ? 'remove' : a.matches('button[aria-label^=Attach]') ? 'attach' : 'other'"; }
wait_active() { ab wait --fn "(() => { const a = document.activeElement; return $1; })()" >/dev/null 2>&1; }
paste_png() { evm <<'JS' >/dev/null
const dt = new DataTransfer(); dt.items.add(await mk("pasted.png", "#8a8a8a"));
document.querySelector("main textarea").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
return "pasted"
JS
}

# --- AC-1: empty -> disabled; typing enables; clearing disables again ---------------------------------------------------
fresh 1440 900
check "AC-1 fresh page: the Liquid button is disabled" "got $(disabled)" eq "$(disabled)" true
got="$(printf '%s\nconst b = document.querySelector("%s"); const s = getComputedStyle(b); return `border=${s.borderTopColor};color=${s.color};g9=${tok("--g9")};ink=${getComputedStyle(b.querySelector("svg > ellipse")).fill}`' "$TOKEN" "$BTN" | ev)"
check "disabled look: border and label are gray-9" "got $got" same "$(kv border)|$(kv color)" "$(kv g9)|$(kv g9)"
type_note "a"
check "AC-1 after typing a: enabled" "got $(disabled)" eq "$(disabled)" false
got="$(printf '%s\nconst s = getComputedStyle(document.querySelector("%s")); return `border=${s.borderTopColor};g12=${tok("--g12")}`' "$TOKEN" "$BTN" | ev)"
check "enabled look: border is gray-12" "got $got" same "$(kv border)" "$(kv g12)"
ab focus "$TA" >/dev/null 2>&1; ab press Control+a >/dev/null 2>&1; ab press Backspace >/dev/null 2>&1 # fill "" does not fire an input event
ab wait --fn "document.querySelector('$BTN').disabled === true" >/dev/null 2>&1
check "AC-1 after clearing: disabled again" "got $(disabled)" eq "$(disabled)" true
ab fill "$TA" "   " >/dev/null 2>&1
ab press Enter >/dev/null 2>&1
check "spaces only: Enter does nothing, the button stays disabled" "got $(value)/$(disabled)" eq "$(value)/$(disabled)" "   /true"

# --- Fitts, Von Restorff ------------------------------------------------------------------------------------------------
for w in 1440 375; do
  fresh "$w" 812
  type_note "a"
  got="$(ev 'const r = document.querySelector("'"$BTN"'").getBoundingClientRect(), c = document.querySelector("'"$TA"'").closest("[data-prompt-input]").getBoundingClientRect(); return `w=${r.width};h=${r.height};inside=${r.top >= c.top && r.bottom <= c.bottom && r.left >= c.left && r.right <= c.right}`')"
  check "Fitts $w: the button is >= 44 x 44 and inside the composer" "got $got" eq "$(ge "$(kv w)" 44 && ge "$(kv h)" 44 && echo ok)|$(kv inside)" "ok|true"
done
got="$(ev 'return `liquid=${document.querySelectorAll("[data-liquid-button]").length};submit=${document.querySelectorAll("button[type=submit], input[type=submit]").length}`')"
check "Von Restorff: exactly one Liquid button and no other submit" "got $got" eq "$(kv liquid)|$(kv submit)" "1|0"

# --- AC-4: Enter clears in the same frame, Shift+Enter adds a line ------------------------------------------------------
ARM='const ta = document.querySelector("main textarea"); window.__v = null; ta.addEventListener("keydown", () => requestAnimationFrame(() => { window.__v = ta.value; }), { capture: true, once: true }); return "armed"'
fresh 1440 900
type_note "hello"
ev "$ARM" >/dev/null
ab press Enter >/dev/null 2>&1
ab wait --fn "window.__v !== null" >/dev/null 2>&1
check "AC-4 Enter: the value read one frame after keydown is empty" "got $(ev 'return "[" + window.__v + "]"')" eq "$(ev 'return "[" + window.__v + "]"')" "[]"
type_note "hi"
ab press Shift+Enter >/dev/null 2>&1
# The newline is the default action of the char event that follows the keydown, so it can land after the next frame: wait on it.
check "AC-4 Shift+Enter: a line is added and nothing is cleared" "got $(value)" wait_value 'hi\n'

# --- AC-5: click, Enter on the button, tap each submit -------------------------------------------------------------------
fresh 1440 900
type_note "by click"
ab click "$BTN" >/dev/null 2>&1
check "AC-5 click on the button clears the note" "got $(value)" wait_value ""
type_note "by enter"
ab focus "$BTN" >/dev/null 2>&1
ab press Enter >/dev/null 2>&1
check "AC-5 Enter on the focused button clears the note" "got $(value)" wait_value ""
SAVED="$SESSION"; SESSION="$TOUCH_SESSION"
ab open about:blank >/dev/null 2>&1
ab set device "iPhone 12" >/dev/null 2>&1
ab set viewport 375 812 >/dev/null 2>&1
ab open "$BASE_URL/suggestions" >/dev/null 2>&1 || ab open "$BASE_URL/suggestions" >/dev/null 2>&1
ab wait --fn "!!document.querySelector('$TA') && !!document.querySelector('$BTN')" >/dev/null 2>&1
type_note "by tap"
ab tap "$BTN" >/dev/null 2>&1
check "AC-5 tap on the button clears the note at 375" "got $(value)" wait_value ""
SESSION="$SAVED"

# --- Growth: 10 lines show 6, then scroll --------------------------------------------------------------------------------
fresh 1440 900
ab fill "$TA" "$(printf 'l1\nl2\nl3\nl4\nl5\nl6\nl7\nl8\nl9\nl10')" >/dev/null 2>&1
ab wait --fn "(() => { const s = getComputedStyle(document.querySelector('$TA')); return Math.abs((parseFloat(s.height) - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom)) / parseFloat(s.lineHeight) - 6) < 0.25 && s.overflowY === 'auto'; })()" >/dev/null 2>&1 # the 180ms growth tween has ended
got="$(ev 'const t = document.querySelector("'"$TA"'"), s = getComputedStyle(t); const pad = parseFloat(s.paddingTop) + parseFloat(s.paddingBottom); return `rows=${((parseFloat(s.height) - pad) / parseFloat(s.lineHeight)).toFixed(2)};overflow=${s.overflowY}`')"
check "growth: 10 lines show 6 text rows and scroll" "got $got" eq "$(le "$(kv rows)" 6.25 && ge "$(kv rows)" 5.75 && echo ok)|$(kv overflow)" "ok|auto"
ab screenshot "$SHOTS_DIR/prompt-growth-1440.png" >/dev/null 2>&1

# --- Resize: the box re-measures when its width changes, with no keystroke (#228) ---------------------------------------------
# `need` is the height the draft wants at the current width, measured on a hidden clone so the probe never touches the box.
SIZE='const t = document.querySelector("'"$TA"'"), s = getComputedStyle(t); const c = t.cloneNode(true); c.value = t.value; Object.assign(c.style, { position: "absolute", visibility: "hidden", height: "auto", width: `${t.offsetWidth}px` }); t.parentElement.append(c); const need = c.scrollHeight; c.remove(); const cap = parseFloat(s.lineHeight) * 6 + parseFloat(s.paddingTop) + parseFloat(s.paddingBottom); const want = Math.min(need, cap), over = need > cap ? "auto" : "hidden";'
SETTLED="(() => { $SIZE return Math.abs(t.clientHeight - want) < 1 && s.overflowY === over; })()"
size_state() { ev "$SIZE return \`h=\${t.clientHeight};want=\${Math.round(want)};need=\${Math.round(need)};cap=\${Math.round(cap)};ov=\${s.overflowY};wantov=\${over}\`"; }
fresh 1440 900
ab fill "$TA" "$(printf 'word %.0s' $(seq 60))" >/dev/null 2>&1
ab wait --fn "$SETTLED" >/dev/null 2>&1
got="$(size_state)"
check "resize: at 1440 the 60-word draft is under the cap and the box fits it" "got $got" eq "$(awk -v n="$(kv need)" -v c="$(kv cap)" 'BEGIN{print (n>0 && n<c) ? "under" : "over"}')|$(kv h)|$(kv ov)" "under|$(kv want)|hidden"
ab set viewport 375 812 >/dev/null 2>&1
ab wait --fn "$SETTLED" >/dev/null 2>&1
got="$(size_state)"
check "resize 1440 -> 375: the draft passes the cap, the box grows to 6 lines and scrolls, no keystroke" "got $got" eq "$(awk -v n="$(kv need)" -v c="$(kv cap)" 'BEGIN{print (n>c && c>0) ? "over" : "under"}')|$(kv h)|$(kv ov)" "over|$(kv want)|auto"
ab set viewport 1440 900 >/dev/null 2>&1
ab wait --fn "$SETTLED" >/dev/null 2>&1
got="$(size_state)"
check "resize 375 -> 1440: the box shrinks back to the draft and stops scrolling" "got $got" eq "$(awk -v n="$(kv need)" -v c="$(kv cap)" 'BEGIN{print (n>0 && n<c) ? "under" : "over"}')|$(kv h)|$(kv ov)" "under|$(kv want)|hidden"

# --- Liquid: ink is one tween (no overshoot, settled by 450ms, no breathing), press 0.97 + one-off gray ring ---------------
fresh 1440 900
type_note "a"
ev 'const b = document.querySelector("'"$BTN"'"); const ink = b.querySelector("svg > ellipse"); const s = window.__ink = { rows: [], done: false };
  b.addEventListener("pointerenter", (e) => { const t0 = e.timeStamp; const loop = () => { const t = performance.now() - t0; s.rows.push([t, parseFloat(ink.getAttribute("rx"))]); if (t < 900) requestAnimationFrame(loop); else s.done = true; }; loop(); }, { once: true, capture: true }); return "armed"' >/dev/null
ab hover "$BTN" >/dev/null 2>&1
ab wait --fn "window.__ink.done" >/dev/null 2>&1
got="$(ev 'const rows = window.__ink.rows, end = rows.at(-1)[1], max = Math.max(...rows.map((r) => r[1])); const late = rows.filter((r) => r[0] >= 500).map((r) => r[1]); const at450 = rows.find((r) => r[0] >= 450)[1]; return `end=${end};over=${(max - end).toFixed(2)};gap450=${Math.abs(at450 - end).toFixed(2)};drift=${(Math.max(...late) - Math.min(...late)).toFixed(2)}`')"
echo "info  ink: $got"
check "ink: fills the button, no overshoot, settled by 450ms, no breathing after" "got $got" eq "$(ge "$(kv end)" 60 && le "$(kv over)" 0.5 && le "$(kv gap450)" 0.5 && le "$(kv drift)" 0.5 && echo ok)" ok
ev 'const b = document.querySelector("'"$BTN"'"); window.__d = (type) => b.dispatchEvent(new PointerEvent(type, { bubbles: true, pointerType: "mouse", clientX: 40, clientY: 20 })); window.__d("pointerdown"); const c = b.querySelector("svg > circle"); window.__ring = `display=${getComputedStyle(c).display};stroke=${getComputedStyle(c).stroke}`; return "down"' >/dev/null
ab wait --fn "getComputedStyle(document.querySelector('$BTN')).scale === '0.97'" >/dev/null 2>&1
check "press: the button scales to 0.97" "got $(ev 'return getComputedStyle(document.querySelector("'"$BTN"'")).scale')" eq "$(ev 'return getComputedStyle(document.querySelector("'"$BTN"'")).scale')" 0.97
got="$(ev 'return window.__ring')" # read in the same tick as the pointerdown, the ring lasts 400ms
check "press: the ring shows and is not the demo violet" "got $got" eq "$(kv display)|$([ "$(kv stroke)" != "rgb(97, 95, 255)" ] && echo gray)" "block|gray"
ab wait --fn "getComputedStyle(document.querySelector('$BTN svg > circle')).display === 'none'" >/dev/null 2>&1
check "press: the ring is one-off, gone within a second" "got $(ev 'return getComputedStyle(document.querySelector("'"$BTN"' svg > circle")).display')" eq "$(ev 'return getComputedStyle(document.querySelector("'"$BTN"' svg > circle")).display')" none
ev 'window.__d("pointerup"); return "up"' >/dev/null
ab wait --fn "getComputedStyle(document.querySelector('$BTN')).scale === 'none' || getComputedStyle(document.querySelector('$BTN')).scale === '1'" >/dev/null 2>&1
check "press: release restores the scale" "got $(ev 'return getComputedStyle(document.querySelector("'"$BTN"'")).scale')" eq "$(ev 'const s = getComputedStyle(document.querySelector("'"$BTN"'")).scale; return s === "none" || s === "1"')" true
ev 'const b = document.querySelector("'"$BTN"'"); b.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerType: "touch", clientX: 40, clientY: 20 })); return "touch-down"' >/dev/null
check "press by touch: no ring" "got $(ev 'return getComputedStyle(document.querySelector("'"$BTN"' svg > circle")).display')" eq "$(ev 'return getComputedStyle(document.querySelector("'"$BTN"' svg > circle")).display')" none

# --- Focus ring on the button in both themes ----------------------------------------------------------------------------
for theme in light dark; do
  if [ "$theme" = dark ]; then fresh 1440 900 dark; else fresh 1440 900; fi
  type_note "a"
  ab focus "$TA" >/dev/null 2>&1
  ab press Tab >/dev/null 2>&1 # attach
  ab press Tab >/dev/null 2>&1 # send
  ab wait --fn "document.activeElement === document.querySelector('$BTN')" >/dev/null 2>&1
  got="$(printf '%s\nconst b = document.querySelector("%s"); const s = getComputedStyle(b); return `on=${document.activeElement === b};width=${s.outlineWidth};style=${s.outlineStyle};color=${s.outlineColor};ring=${tok("--focus-ring")}`' "$TOKEN" "$BTN" | ev)"
  check "focus $theme: Tab twice from the textarea (attach, then send) lands on the button with the 2px site ring" "got $got" eq "$(kv on)|$(kv width)|$(kv style)|$(kv color)" "true|2px|solid|$(kv ring)"
done

# --- [b] AC-2: typed text, a pasted image and a dropped image -> text and two thumbnails; an image alone still sends -----------
fresh 1440 900
ab fill "$TA" "Note with screenshots" >/dev/null 2>&1
paste_png
check "AC-2 paste: one thumbnail" "got $(thumbs)" wait_thumbs 1
evm <<'JS' >/dev/null
const dt = new DataTransfer(); dt.items.add(await mk("dropped.png", "#b0b0b0"));
document.querySelector("[data-prompt-input]").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
return "dropped"
JS
check "AC-2 drop: two thumbnails and the text is still there" "got $(thumbs)/$(value)" wait_thumbs 2
check "AC-2 the text stays in the textarea" "got $(value)" eq "$(value)" "Note with screenshots"
ab screenshot "$SHOTS_DIR/prompt-ours-1440.png" >/dev/null 2>&1
got="$(ev "const r = [...$COMPOSER.querySelectorAll('img')].map((i) => i.getBoundingClientRect()); return 'n=' + r.length + ';w=' + r.map((x) => x.width).join('/') + ';h=' + r.map((x) => x.height).join('/') + ';gap=' + (r[1].left - r[0].right)")"
check "AC-2 thumbnails are 56px squares 8px apart" "got $got" eq "$(kv n)|$(kv w)|$(kv h)|$(kv gap)" "2|56/56|56/56|8"
ab focus "$TA" >/dev/null 2>&1; ab press Control+a >/dev/null 2>&1; ab press Backspace >/dev/null 2>&1
ab wait --fn "document.querySelector('$TA').value === ''" >/dev/null 2>&1
check "AC-2 text cleared, two images: the button is still enabled" "got $(disabled)" eq "$(disabled)" false
got="$(ev "window.__srcs = [...$COMPOSER.querySelectorAll('img')].map((i) => i.src); return 'ok'")"
ab press Enter >/dev/null 2>&1
check "AC-2 Enter with only images sends: both thumbnails go" "got $(thumbs)" wait_thumbs 0
check "AC-2 submit revokes the thumbnail URLs" "got $(ev 'return Promise.all(window.__srcs.map((s) => fetch(s).then(() => "alive", () => "revoked"))).then((r) => r.join("/"))')" eq "$(ev 'return Promise.all(window.__srcs.map((s) => fetch(s).then(() => "alive", () => "revoked"))).then((r) => r.join("/"))')" "revoked/revoked"

# --- [b] AC-3: refusals sit under the input, the text stays ------------------------------------------------------------------
fresh 1440 900
ab fill "$TA" "keep me" >/dev/null 2>&1
evm <<'JS' >/dev/null
choose([big("six.png", 6 * 1024 * 1024)]); return "chosen"
JS
check "AC-3 a 6 MiB image: the status line names the limit" "got $(status)" wait_status "Not saved: the image is over 5 MB."
check "AC-3 the typed text is kept and no thumbnail was added" "got $(value)/$(thumbs)" eq "$(value)/$(thumbs)" "keep me/0"
got="$(ev "const p = $COMPOSER.nextElementSibling, c = $COMPOSER.getBoundingClientRect(), r = p.getBoundingClientRect(); return 'below=' + (r.top >= c.bottom) + ';role=' + p.getAttribute('role')")"
check "AC-3 the line is under the composer and is a status" "got $got" eq "$(kv below)|$(kv role)" "true|status"
evm <<'JS' >/dev/null
choose([big("exact.png", 5 * 1024 * 1024)]); return "chosen"
JS
check "AC-3 exactly 5 MiB is accepted and clears the line" "got $(thumbs)/$(status)" wait_status ""
check "AC-3 the 5 MiB image is a thumbnail" "got $(thumbs)" eq "$(thumbs)" 1
evm <<'JS' >/dev/null
const f = new File(["plain"], "notes.txt", { type: "text/plain" }); choose([f]); return "chosen"
JS
check "AC-3 a text file: the type line" "got $(status)" wait_status "Not saved: the image is not a PNG, JPEG, WebP or GIF."
evm <<'JS' >/dev/null
const fs = []; for (let i = 0; i < 4; i++) fs.push(await mk("p" + i + ".png", "#999999")); choose(fs); return "chosen"
JS
check "AC-3 a fifth image: the first four stay, the count line shows" "got $(thumbs)/$(status)" wait_status "Not saved: attach at most 4 images."
check "AC-3 four thumbnails after the refusal" "got $(thumbs)" eq "$(thumbs)" 4

# --- [b] Boxes, Tab order, focus after remove ------------------------------------------------------------------------------
fresh 1440 900
paste_png
wait_thumbs 1
got="$(ev 'const b = (s) => document.querySelector(s).getBoundingClientRect(); const a = b("button[aria-label^=Attach]"), r = b("button[aria-label^=Remove]"); return `aw=${a.width};ah=${a.height};rw=${r.width};rh=${r.height}`')"
check "attach and remove are each >= 44 x 44" "got $got" eq "$(ge "$(kv aw)" 44 && ge "$(kv ah)" 44 && ge "$(kv rw)" 44 && ge "$(kv rh)" 44 && echo ok)" ok
out="$(ev 'return document.querySelector("button[aria-label^=Remove]").getAttribute("aria-label")')"; grep -q '^Remove pasted.png$' <<<"$out" && echo "PASS remove is labelled with the file name" || { echo "FAIL remove label"; failed=1; }
ab focus "button[aria-label^=Remove]" >/dev/null 2>&1
ab press Tab >/dev/null 2>&1; wait_active "a.matches('$TA')"
t1="$(active)"
ab press Tab >/dev/null 2>&1; wait_active "a.matches('button[aria-label^=Attach]')"
t2="$(active)"
ab press Tab >/dev/null 2>&1; wait_active "a.matches('$BTN')"
t3="$(active)"
check "Tab from remove: textarea, attach, send" "got $t1,$t2,$t3" eq "$t1,$t2,$t3" "textarea,attach,send"
ab focus "$TA" >/dev/null 2>&1
ab press Shift+Tab >/dev/null 2>&1; wait_active "a.matches('button[aria-label^=Remove]')"
check "Shift+Tab from the textarea returns to remove" "got $(active)" eq "$(active)" remove
ab click "button[aria-label^=Remove]" >/dev/null 2>&1
check "remove: the thumbnail goes" "got $(thumbs)" wait_thumbs 0
wait_active "a.matches('$TA')"
check "remove: focus moves to the textarea" "got $(active)" eq "$(active)" textarea
check "remove: the image-only note is disabled again" "got $(disabled)" eq "$(disabled)" true

# --- [b] Reduced motion: no ink animation, no ring, still sends ---------------------------------------------------------------
fresh 1440 900 reduced
type_note "a"
ab hover "$BTN" >/dev/null 2>&1
ab wait --fn "parseFloat(document.querySelector('$BTN svg > ellipse').getAttribute('rx')) >= 60" >/dev/null 2>&1
got="$(ev 'const b = document.querySelector("'"$BTN"'"); return `running=${b.getAnimations({ subtree: true }).filter((a) => a.playState === "running").length};ring=${getComputedStyle(b.querySelector("svg > circle")).display}`')"
check "reduced motion: the ink jumped, nothing is running, no ring" "got $got" eq "$(kv running)|$(kv ring)" "0|none"
ab click "$BTN" >/dev/null 2>&1
check "reduced motion: the button still sends" "got $(value)" wait_value ""

# --- Side-by-side shots of our Liquid button (the demo shots are taken from the vendor pages by hand) ----------------------------
fresh 1440 900
ab screenshot "$BTN" "$SHOTS_DIR/liquid-ours-disabled.png" >/dev/null 2>&1
type_note "a"
ab screenshot "$BTN" "$SHOTS_DIR/liquid-ours-rest.png" >/dev/null 2>&1
ab hover "$BTN" >/dev/null 2>&1
ab wait --fn "parseFloat(document.querySelector('$BTN svg > ellipse').getAttribute('rx')) >= 60" >/dev/null 2>&1
ab screenshot "$BTN" "$SHOTS_DIR/liquid-ours-hover.png" >/dev/null 2>&1

fresh 375 812
type_note "A note to myself about the contrast of the tags in the article footer."
paste_png
wait_thumbs 1
ab screenshot "$SHOTS_DIR/prompt-ours-375.png" >/dev/null 2>&1

echo "info  shots in $SHOTS_DIR"
[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
