#!/usr/bin/env bash
# E06 prompt input (#76). Part [a]: the Liquid submit button is disabled while the note is empty (AC-1); Enter submits and
# clears in the same frame, Shift+Enter adds a line (AC-4); click, Enter on the button and a tap each submit (AC-5); the
# box grows to 6 lines then scrolls; the button is >= 44px, inside the composer, and the only submit (Fitts, Von Restorff);
# the ink is one 400ms tween with no overshoot and no breathing, press is 0.97 with a one-off gray ring that touch skips,
# disabled is gray-9, the focus ring is the site ring in both themes. Until #77 a submit is "the input cleared".
# Needs a dev server with the flag on, on the worktree's own port:
#   ENABLE_SUGGESTIONS=1 npx next dev -p 3102
#   BASE_URL=http://localhost:3102 bash tests/e2e/e06-prompt.sh
# Env: BASE_URL (default http://localhost:3102), SHOTS_DIR (default results/e06/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3102}"
SHOTS_DIR="${SHOTS_DIR:-results/e06/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e06-prompt)"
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
ab screenshot "$SHOTS_DIR/prompt-ours-1440.png" >/dev/null 2>&1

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
  ab press Tab >/dev/null 2>&1
  got="$(printf '%s\nconst b = document.querySelector("%s"); const s = getComputedStyle(b); return `on=${document.activeElement === b};width=${s.outlineWidth};style=${s.outlineStyle};color=${s.outlineColor};ring=${tok("--focus-ring")}`' "$TOKEN" "$BTN" | ev)"
  check "focus $theme: Tab from the textarea lands on the button with the 2px site ring" "got $got" eq "$(kv on)|$(kv width)|$(kv style)|$(kv color)" "true|2px|solid|$(kv ring)"
done
fresh 375 812
type_note "A note to myself about the contrast of the tags in the article footer."
ab screenshot "$SHOTS_DIR/prompt-ours-375.png" >/dev/null 2>&1

echo "info  shots in $SHOTS_DIR"
[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
