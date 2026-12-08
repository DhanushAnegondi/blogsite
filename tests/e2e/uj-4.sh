#!/usr/bin/env bash
# E08 UJ-4 (#101) AC-1 and AC-2: Dhanush leaves himself a note with a screenshot and sees it logged.
# SECTIONS (default "flow failures off", any subset, space separated; the one port holds one server at a time):
#   flow      UJ-4 steps 1-5 in four modes (mouse, keyboard, touch, reduced motion): runs tests/e2e/e06-uj4-partial.sh
#             (rail link, note + pasted PNG, message and empty receipt in the same frame, receipt filled < 400ms after
#             Enter, the note under the receipt's heading in suggestions.md) and folds its lines in under "UJ-4 flow".
#             That script submits once per mode, so suggestions.md must gain exactly 4 dated headings and each mode's
#             note once. Then a shots pass (own submits, after the count) saves uj-4-<mode>-2.png and -4.png.
#   failures  mouse 1440: a 6 MB PNG keeps the typed text and says why; a forced 500 shows NOT LOGGED, "Not saved: ..."
#             and Try again, which resends the same text once (one more heading, the first send left none).
#   off       flag-off server (OFF_BASE_URL, required): /suggestions answers 404 and the rail has no Suggestions link.
# flow and failures need a flag-on dev server and the folder it writes to (never the repo's suggestions/):
#   export SUGGESTIONS_DIR="$(cygpath -m "$(mktemp -d)")" && ENABLE_SUGGESTIONS=1 npx next dev -p 3103
#   BASE_URL=http://localhost:3103 SECTIONS="flow failures" bash tests/e2e/uj-4.sh
# off needs a production server with the flag unset, on the same port after the dev server is stopped:
#   npm run build && npx next start -p 3103
#   SECTIONS=off OFF_BASE_URL=http://localhost:3103 bash tests/e2e/uj-4.sh
# Env: SECTIONS, BASE_URL (default http://localhost:3103), OFF_BASE_URL, SUGGESTIONS_DIR, SHOTS_DIR (default
# results/e08/shots; an absolute one is a drive path, D:/...).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition with a limit, never a fixed delay.
set -uo pipefail

SECTIONS="${SECTIONS:-flow failures off}"
BASE_URL="${BASE_URL:-http://localhost:3103}"
OFF_BASE_URL="${OFF_BASE_URL:-}"
SHOTS_DIR="${SHOTS_DIR:-results/e08/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix uj-4-$$)"
TA="main textarea"
BTN="[data-liquid-button]"
export AGENT_BROWSER_DEFAULT_TIMEOUT="${AGENT_BROWSER_DEFAULT_TIMEOUT:-8000}"
failed=0
mkdir -p "$SHOTS_DIR"

want() { case " $SECTIONS " in *" $1 "*) return 0 ;; *) return 1 ;; esac; }
check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { MSYS2_ARG_CONV_EXCL='*' agent-browser --session "$SESSION" "$@"; }
ev() { { printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
kv() { printf '%s' "$got" | tr ';' '\n' | awk -F= -v k="$1" '$1==k{print substr($0, length(k)+2)}'; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

for s in $SECTIONS; do case "$s" in flow | failures | off) ;; *) echo "FAIL unknown section '$s' (flow failures off)"; exit 1 ;; esac; done

if want flow || want failures; then
  [ -n "${SUGGESTIONS_DIR:-}" ] || { echo "FAIL SUGGESTIONS_DIR is unset: flow and failures read the folder the flag-on dev server writes to (header of this file)"; exit 1; }
  [ "$(cygpath -m "$SUGGESTIONS_DIR")" != "$(cygpath -m "$PWD")/suggestions" ] || { echo "FAIL SUGGESTIONS_DIR is the repo's suggestions/ folder: use a temp folder"; exit 1; }
  NOTES="$SUGGESTIONS_DIR/suggestions.md"
  if [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/suggestions")" != 200 ]; then echo "FAIL preflight: $BASE_URL/suggestions is not 200. Start the flag-on dev server (header of this file)."; exit 1; fi
fi
if want off && [ -z "$OFF_BASE_URL" ]; then echo "FAIL SECTIONS has 'off' but OFF_BASE_URL is unset: the flag-off server is never skipped silently (header of this file)"; exit 1; fi

declare -A n0
headings() { local n; n="$(grep -c '^## ' "$NOTES" 2>/dev/null)"; echo "${n:-0}"; }
mentions() { local n; n="$(grep -cF "$1" "$NOTES" 2>/dev/null)"; echo "${n:-0}"; }

# In-page helpers, as in e06-response.sh: wrap() records every POST to /api/suggestions and answers the next with
# window.__force; fill() types a note like a reader and pastes a PNG (the synthetic ClipboardEvent of the E06 scripts).
LIB='const frame = () => new Promise((r) => requestAnimationFrame(() => r()));
const ta = () => document.querySelector("main textarea");
const entries = () => [...document.querySelectorAll("[data-entry]")];
const newest = () => entries().pop();
const slotOf = (e) => (e && e.querySelector("[role=status]")) || document.createElement("div");
const capOf = (e) => (e && e.querySelector("figcaption") || {}).textContent || "";
const until = async (fn, ms = 20000) => { const t0 = performance.now(); while (performance.now() - t0 < ms && !fn()) await frame(); return fn(); };
const setText = (text) => { Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set.call(ta(), text); ta().dispatchEvent(new Event("input", { bubbles: true })); };
const png = () => new Promise((res) => { const c = document.createElement("canvas"); c.width = 160; c.height = 120; const x = c.getContext("2d"); x.fillStyle = "#8a8a8a"; x.fillRect(0, 0, 160, 120); c.toBlob((b) => res(new File([b], "note.png", { type: "image/png" })), "image/png"); });
const fill = async (text) => {
  const thumb = () => document.querySelector("[data-prompt-input] img") && !document.querySelector("[data-liquid-button]").disabled;
  for (let i = 0; i < 6 && !thumb(); i++) { // a paste before hydration is lost: repeat until the thumbnail shows (issue 354)
    setText(text);
    const dt = new DataTransfer(); dt.items.add(await png());
    ta().dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
    await until(thumb, 3000);
  }
  return thumb();
};
const wrap = () => {
  if (window.__posts) return;
  window.__posts = []; window.__force = null;
  const real = window.fetch;
  window.fetch = (url, init) => {
    if (!String(url).includes("/api/suggestions")) return real(url, init);
    const body = init && init.body;
    window.__posts.push(body && body.get ? body.get("text") : "");
    const f = window.__force; window.__force = null;
    if (f === "500") return Promise.resolve(new Response(JSON.stringify({ ok: false, reason: "the disk is full" }), { status: 500 }));
    return real(url, init);
  };
};'
evl() { { printf '%s\n' "$LIB"; cat; } | ev; }

fresh() { # fresh <width> <height> [touch|reduced-motion]: a new /suggestions load, waiting for the composer
  ab close >/dev/null 2>&1; ab open about:blank >/dev/null 2>&1
  ab set viewport "$1" "$2" >/dev/null 2>&1
  [ "${3:-}" = touch ] && ab set device "iPhone 14" >/dev/null 2>&1
  if [ "${3:-}" = reduced-motion ]; then ab set media light reduced-motion >/dev/null 2>&1; else ab set media light >/dev/null 2>&1; fi
  local i
  for i in 1 2 3; do # the first navigation after a device switch can abort with exit 0
    ab open "$BASE_URL/suggestions" >/dev/null 2>&1
    ab wait --load load >/dev/null 2>&1
    [ "$(ev "return location.pathname")" = /suggestions ] && break
  done
  ab wait --fn "!!document.querySelector('$TA') && !!document.querySelector('$BTN')" >/dev/null 2>&1
}

# --- flow: UJ-4 steps 1-5, four modes --------------------------------------------------------------------------------------------
if want flow; then
  # warm-up by browser: curl compiles the page but not the client chunks the first rail click loads (issue 329), so step 1 read "/"
  ab close >/dev/null 2>&1; ab open about:blank >/dev/null 2>&1; ab set viewport 1440 900 >/dev/null 2>&1
  for i in 1 2 3; do # the first open from about:blank aborts (net::ERR_ABORTED) and leaves the page blank (issue 354)
    AGENT_BROWSER_DEFAULT_TIMEOUT=60000 ab open "$BASE_URL/" >/dev/null 2>&1
    [ "$(ev "return location.pathname")" = / ] && break
  done
  AGENT_BROWSER_DEFAULT_TIMEOUT=60000 ab click '[data-rail] [data-nav-link][href="/suggestions"]' >/dev/null 2>&1
  AGENT_BROWSER_DEFAULT_TIMEOUT=60000 ab wait --fn "location.pathname === '/suggestions' && !!document.querySelector('$TA')" >/dev/null 2>&1
  wp="$(ev "return location.pathname")" # a renamed rail selector leaves the page here and warms nothing (issue 354)
  [ "$wp" = /suggestions ] || check "warm-up: the rail click reached /suggestions" "location.pathname is '$wp' after the wait" false
  h0="$(headings)"
  for m in mouse keyboard touch reduced-motion; do n0[$m]="$(mentions "uj4 $m note")"; done
  out="$(BASE_URL="$BASE_URL" SUGGESTIONS_DIR="$SUGGESTIONS_DIR" bash tests/e2e/e06-uj4-partial.sh 2>&1)"
  code=$?
  pass="$(grep -c '^PASS ' <<<"$out")"
  grep -E '^(PASS|FAIL) ' <<<"$out" | sed 's/^\(PASS\|FAIL\) /\1 UJ-4 flow /'
  check "UJ-4 flow: e06-uj4-partial.sh exits 0 with 20 PASS lines (4 modes x 5 steps) and no FAIL" "exit $code, $pass PASS, $(grep -c '^FAIL ' <<<"$out") FAIL" eq "$code|$pass|$(grep -c '^FAIL ' <<<"$out")" "0|20|0"
  check "UJ-4 flow: suggestions.md gained exactly 4 dated headings (one submit per mode)" "before $h0, after $(headings)" eq "$(( $(headings) - h0 ))" 4
  for m in mouse keyboard touch reduced-motion; do
    check "UJ-4 flow: the $m note was added to suggestions.md once" "before ${n0[$m]}, after $(mentions "uj4 $m note")" eq "$(( $(mentions "uj4 $m note") - n0[$m] ))" 1
  done
  # shots pass: its own submits, after the count above
  for mode in mouse keyboard touch reduced-motion; do
    case "$mode" in touch) fresh 375 812 touch ;; reduced-motion) fresh 1440 900 reduced-motion ;; *) fresh 1440 900 ;; esac
    evl <<JS >/dev/null
await fill("uj4 $mode shot"); return "ready"
JS
    ab screenshot "$SHOTS_DIR/uj-4-$mode-2.png" >/dev/null 2>&1
    case "$mode" in
      keyboard) ab focus "$TA" >/dev/null 2>&1; ab press Enter >/dev/null 2>&1 ;;
      touch) ab tap "$BTN" >/dev/null 2>&1 ;;
      *) ab click "$BTN" >/dev/null 2>&1 ;;
    esac
    got="$(evl <<'JS'
await until(() => newest() && newest().dataset.status === "saved");
return `status=${newest() ? newest().dataset.status : "none"}`
JS
)"
    check "UJ-4 flow: $mode shots pass, the receipt is filled" "got $got" eq "$(kv status)" saved
    ab screenshot "$SHOTS_DIR/uj-4-$mode-4.png" >/dev/null 2>&1
  done
fi

# --- failures: an oversize image, a forced 500 + Try again (mouse, 1440) ---------------------------------------------------------
if want failures; then
  fresh 1440 900
  evl <<'JS' >/dev/null
wrap(); setText("keep me");
const u = new Uint8Array(6 * 1024 * 1024); u.set([137, 80, 78, 71, 13, 10, 26, 10]);
const dt = new DataTransfer(); dt.items.add(new File([u], "six.png", { type: "image/png" }));
const input = document.querySelector("input[type=file]"); input.files = dt.files; input.dispatchEvent(new Event("change", { bubbles: true }));
return "chosen"
JS
  h0="$(headings)"; r0="$(mentions 'uj4 retry note')"
  got="$(evl <<'JS'
const c = ta().closest("[data-prompt-input]");
await until(() => c.nextElementSibling && c.nextElementSibling.textContent.includes("Not saved"));
const p = c.nextElementSibling;
return `line=${p ? p.textContent : "none"};text=${ta().value};thumbs=${c.querySelectorAll("img").length};role=${p ? p.getAttribute("role") : ""}`
JS
)"
  check "UJ-4 failure: a 6 MB image says 'Not saved: the image is over 5 MB.' in a status line" "got $got" eq "$(kv line)|$(kv role)" "Not saved: the image is over 5 MB.|status"
  check "UJ-4 failure: the typed text stays and no thumbnail was added" "got $got" eq "$(kv text)|$(kv thumbs)" "keep me|0"
  ab screenshot "$SHOTS_DIR/uj-4-mouse-oversize.png" >/dev/null 2>&1
  check "UJ-4 failure: nothing was written for the refused image" "before $h0, after $(headings)" eq "$(headings)" "$h0"

  got="$(evl <<'JS'
window.__force = "500"; setText("uj4 retry note");
ta().dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", code: "Enter", bubbles: true, cancelable: true }));
await until(() => newest() && newest().dataset.status === "failed");
const s = slotOf(newest()), b = s.querySelector("button");
return `status=${newest() ? newest().dataset.status : "none"};cap=${capOf(newest())};slot=${s.textContent};btn=${b ? b.textContent.trim() : ""}`
JS
)"
  check "UJ-4 failure: a forced 500 shows NOT LOGGED in the receipt" "got $got" eq "$(kv status)|$(kv cap | grep -c 'Rcvd NOT LOGGED')" "failed|1"
  check "UJ-4 failure: the slot reads 'Not saved: ' with the reason, and offers Try again" "got $got" eq "$(kv slot | grep -c 'Not saved: .*\.')|$(kv btn)" "1|Try again"
  ab screenshot "$SHOTS_DIR/uj-4-mouse-failed.png" >/dev/null 2>&1
  check "UJ-4 failure: the failed send wrote nothing" "before $r0, after $(mentions 'uj4 retry note')" eq "$(mentions 'uj4 retry note')" "$r0"
  h1="$(headings)"
  ab click "[data-entry]:last-child [role=status] button" >/dev/null 2>&1
  got="$(evl <<'JS'
await until(() => newest().dataset.status === "saved");
const p = window.__posts;
return `status=${newest().dataset.status};posts=${p.length};same=${p.length >= 2 && p[p.length - 1] === p[p.length - 2] && p[p.length - 1] === "uj4 retry note"}`
JS
)"
  check "UJ-4 failure: Try again resends the same text and the entry turns saved" "got $got" eq "$(kv status)|$(kv same)" "saved|true"
  check "UJ-4 failure: after Try again the file has one more heading and the text once more" "before $h1/$r0, after $(headings)/$(mentions 'uj4 retry note')" eq "$(( $(headings) - h1 ))|$(( $(mentions 'uj4 retry note') - r0 ))" "1|1"
fi

# --- off: the flag-off server -----------------------------------------------------------------------------------------------------
if want off; then
  [ "$(curl -s -o /dev/null -w '%{http_code}' "$OFF_BASE_URL/")" = 200 ] || { echo "FAIL preflight: $OFF_BASE_URL/ is not 200. Start the flag-off production server (header of this file)."; exit 1; }
  check "UJ-4 off: $OFF_BASE_URL/suggestions answers 404" "" eq "$(curl -s -o /dev/null -w '%{http_code}' "$OFF_BASE_URL/suggestions")" 404
  ab close >/dev/null 2>&1; ab open about:blank >/dev/null 2>&1
  ab set viewport 1440 900 >/dev/null 2>&1
  ab open "$OFF_BASE_URL/" >/dev/null 2>&1 || ab open "$OFF_BASE_URL/" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait --fn "document.querySelectorAll('[data-rail] [data-nav-link]').length > 0" >/dev/null 2>&1
  got="$(ev "const l=[...document.querySelectorAll('[data-rail] [data-nav-link]')];return l.length+'|'+l.filter((a)=>a.getAttribute('href')==='/suggestions').length")"
  check "UJ-4 off: the rail has links (>= 2) and none is Suggestions" "got links|suggestions $got" eq "$(awk -F'|' '$1>=2{print $2}' <<<"$got")" 0
fi

[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
