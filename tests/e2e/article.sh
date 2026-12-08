#!/usr/bin/env bash
# Article piece check, one script for every article in content/writing/ (E07 #84 #85 #88 #89, polish3 #242 #245 #248 #262 #270,
# E07 retro R3, polish4 #303 #304 #305 #307). Checks: the page answers 200, at least one code morph, no bare `pre` outside a code morph, every inline figure
# image loads and sits in the sourcetms frame (radius 8px, 32px above and below), each figure opens a larger view that shows its
# image at natural size (an SVG at 1.3x its viewBox width, so its labels print at 9px or more) and gives focus back to the
# figure's button on Esc, on Close and on a click outside; the larger view is a modal dialog: Tab stays inside, the wheel scrolls
# its panel and not the page, and Close stays in view when the image is scrolled sideways at 375; zero console and page errors at 375 and 1440, and a shot of the first
# code morph.
#   bash tests/e2e/article.sh <slug>            # prepare, start a server when the page does not answer, run the checks
#   bash tests/e2e/article.sh prepare <slug>    # only the prepare step
# <slug> is a file name in content/writing/. Drafts are hidden by the loader, so the checks run on a copy of content/ with the
# article published; `humanized:` is added only when the article has none (#270). The server starts after prepare, on the port of
# BASE_URL, and stops with the script.
# Env: BASE_URL (default http://localhost:3101; pass your worktree's port), SHOTS_DIR (default results/e07/shots),
# CONTENT_SRC (default content, the folder prepare copies).
# No -e: every check prints PASS/FAIL, exit 1 when one fails. Every wait is on a condition and has a limit.
set -uo pipefail

SRC="${CONTENT_SRC:-content}"
slugs() { for f in "$SRC"/writing/*.mdx; do basename "$f" .mdx; done; }

prepare() { # prepare <slug>: copy content to scratch/article-<slug>-content with the article published and humanized once
  local out="scratch/article-$1-content" f
  f="$out/writing/$1.mdx"
  rm -rf "$out" && mkdir -p "$out" && cp -r "$SRC"/. "$out/" || return 1
  sed -i 's/^status: draft\r\{0,1\}$/status: published/' "$f" || return 1
  grep -q '^status: published' "$f" || { echo "prepare: writing/$1.mdx has no 'status:' line to publish"; return 1; }
  grep -q '^humanized:' "$f" || sed -i '/^status: published/a humanized: 2026-12-07' "$f" || return 1
  echo "prepared $out"
}

MODE=run
[ "${1:-}" = prepare ] && { MODE=prepare; shift; }
SLUG="${1:-}"
if [ -z "$SLUG" ] || [ ! -f "$SRC/writing/$SLUG.mdx" ]; then
  echo "usage: bash tests/e2e/article.sh [prepare] <slug>; slugs: $(slugs | tr '\n' ' ')"
  exit 2
fi
if [ "$MODE" = prepare ]; then prepare "$SLUG"; exit $?; fi

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e07/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix article-$$)"
ARTICLE="/writing/$SLUG"
CONTENT_OUT="scratch/article-$SLUG-content"
MORPH='document.querySelectorAll("[data-code-morph]")'
INLINE='[...document.querySelectorAll("main figure img")].filter((i) => !i.closest("dialog"))'
OPENERS='document.querySelectorAll("main figure > button[commandfor]")'
failed=0
started=""
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { { printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
until_true() { ev "for (let i = 0; i < 100; i++) { if ($1) return 'true'; await new Promise((r) => setTimeout(r, 50)); } return 'false'"; } # <= 5s
eq() { [ "$1" = "$2" ]; }
ge() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a>=b)}'; }
stop_server() { [ -n "$started" ] && npx kill-port "$PORT" >/dev/null 2>&1; }
trap 'ab close >/dev/null 2>&1 || true; stop_server' EXIT

console_errors() {
  local c e
  c="$(ab console 2>/dev/null | grep -c '^\[error\]')"
  e="$(ab errors --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{process.stdout.write(String(JSON.parse(s).data.errors.length))}catch(e){process.stdout.write('0')}})")"
  echo $((c + e))
}

# --- prepare, then start the server on the copy when the page does not answer yet --------------------------------------------
PORT="${BASE_URL##*:}"; PORT="${PORT%%/*}"
code() { curl -s -m 20 -o /dev/null -w '%{http_code}' "$BASE_URL$ARTICLE"; }
prepare "$SLUG" || exit 1
if [ "$(code)" != 200 ]; then
  CONTENT_DIR="$CONTENT_OUT" npx next dev -p "$PORT" >"scratch/article-$SLUG-server.log" 2>&1 &
  started=1
  for _ in $(seq 1 90); do [ "$(code)" = 200 ] && break; sleep 2; done # <= 3 min for a cold compile
fi
code="$(code)"
if [ "$code" != 200 ]; then echo "FAIL preflight: $BASE_URL$ARTICLE answers $code (server log: scratch/article-$SLUG-server.log)"; exit 1; fi
echo "PASS preflight: $ARTICLE answers 200"

open_page() { # open_page <w> <h> [dark|light]
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$1" "$2" >/dev/null 2>&1
  ab set media "${3:-light}" >/dev/null 2>&1
  ab open "$BASE_URL$ARTICLE" >/dev/null 2>&1 || ab open "$BASE_URL$ARTICLE" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
}
open_page 1440 900
ab console --clear >/dev/null 2>&1
ab errors --clear >/dev/null 2>&1

# --- the piece: code morphs render, and no raw pre escapes them ----------------------------------------------------------------
check "article renders at least one code morph" "" eq "$(until_true "$MORPH.length >= 1")" true
n="$(ev "return $MORPH.length")"
check "code morph count >= 1 (got $n)" "" ge "${n:-0}" 1
check "no pre outside a code morph" "" eq "$(ev "return [...document.querySelectorAll('pre')].filter((p) => !p.closest('[data-code-morph]')).length")" 0

# --- figures: every inline image (not the larger view's copy) loads, is lazy with its size, and sits in the sourcetms frame ------
imgs="$(ev "return $INLINE.length")"
check "at least one inline figure image (got $imgs)" "" ge "${imgs:-0}" 1
check "every inline figure image loads with a width" "" eq "$(until_true "$INLINE.every((i) => { i.scrollIntoView({ block: 'center' }); return i.complete && i.naturalWidth > 0; })")" true
check "inline images are lazy and carry width and height (no layout jump)" "" eq "$(ev "return $INLINE.every((i) => i.loading === 'lazy' && i.getAttribute('width') && i.getAttribute('height'))")" true
check "frame: image radius 8px, 32px above and below the figure" "" eq "$(ev "return $INLINE.map((i) => { const f = i.closest('figure'), s = getComputedStyle(f); return getComputedStyle(i).borderTopLeftRadius + '|' + s.marginTop + '|' + s.marginBottom; }).every((v) => v === '8px|32px|32px')")" true

# --- the larger view: open, size, and focus back to the figure's button on Esc, Close and a click outside ----------------------
zoom_checks() { # zoom_checks <w> <h>
  local w="$1" h="$2" i k opened
  open_page "$w" "$h"
  ab console --clear >/dev/null 2>&1
  ab errors --clear >/dev/null 2>&1
  k="$(ev "return $OPENERS.length")"
  check "$w: every figure has a larger-view button (got ${k:-0}, need >= 1)" "" ge "${k:-0}" 1
  for ((i = 0; i < ${k:-0}; i++)); do
    ev "const b = $OPENERS[$i]; b.scrollIntoView({ block: 'center' }); document.querySelectorAll('[data-zt]').forEach((e) => e.removeAttribute('data-zt')); b.setAttribute('data-zt', ''); return 1" >/dev/null
    check "$w #$i: the button is at least 44 high and wide" "" eq "$(ev "const r = document.querySelector('[data-zt]').getBoundingClientRect(); return r.width >= 44 && r.height >= 44")" true
    ab click '[data-zt]' >/dev/null 2>&1
    opened="$(until_true "document.querySelector('[data-zt]').closest('figure').querySelector('dialog').matches(':modal')")"
    check "$w #$i: a click opens the larger view" "" eq "$opened" true
    check "$w #$i: the button's name starts with Larger view (#307)" "" eq "$(ev "return document.querySelector('[data-zt]').getAttribute('aria-label').startsWith('Larger view: ')")" true
    check "$w #$i: focus moves to Close" "" eq "$(until_true "document.activeElement && document.activeElement.textContent === 'Close'")" true
    ab press Tab >/dev/null 2>&1
    ab press Tab >/dev/null 2>&1
    ab press Tab >/dev/null 2>&1
    check "$w #$i: three Tabs keep focus inside the dialog (#305)" "" eq "$(ev "return !!document.activeElement.closest('dialog')")" true
    check "$w #$i: the larger image is its natural size (an SVG 1.3x its viewBox width)" "" eq "$(ev "const f = document.querySelector('[data-zt]').closest('figure'), a = f.querySelector('button img'), b = f.querySelector('dialog img'); for (let t = 0; t < 100 && !b.naturalWidth; t++) await new Promise((r) => setTimeout(r, 50)); const want = Number(a.getAttribute('width')) * (/[.]svg([?#]|$)/.test(a.currentSrc) ? 1.3 : 1); return b.getBoundingClientRect().width >= want - 1 && b.naturalWidth > 0")" true
    ab press Escape >/dev/null 2>&1
    check "$w #$i: Esc closes it and focus is back on the figure's button" "" eq "$(until_true "!document.querySelector('dialog:modal') && document.activeElement === document.querySelector('[data-zt]')")" true
    ab click '[data-zt]' >/dev/null 2>&1
    until_true "document.querySelector('dialog:modal')" >/dev/null
    ab click 'dialog button[command=close]' >/dev/null 2>&1
    check "$w #$i: Close closes it and focus is back on the figure's button" "" eq "$(until_true "!document.querySelector('dialog:modal') && document.activeElement === document.querySelector('[data-zt]')")" true
    ab click '[data-zt]' >/dev/null 2>&1
    until_true "document.querySelector('dialog:modal')" >/dev/null
    ab mouse move 6 6 >/dev/null 2>&1
    ab mouse down >/dev/null 2>&1
    ab mouse up >/dev/null 2>&1
    check "$w #$i: a click outside closes it and focus is back on the figure's button" "" eq "$(until_true "!document.querySelector('dialog:modal') && document.activeElement === document.querySelector('[data-zt]')")" true
  done
  check "$w: the page does not scroll sideways" "" eq "$(ev "return document.documentElement.scrollWidth <= innerWidth")" true
  check "$w: zero console and page errors" "" eq "$(console_errors)" 0
}
# --- the larger view's panel scrolls, and Close stays in reach (#303 #304) -------------------------------------------------------
scroll_checks() { # scroll_checks <w> <h> sideways|wheel
  local w="$1" h="$2" how="$3" i k
  open_page "$w" "$h"
  k="$(ev "return $OPENERS.length")"
  check "$w $how: every figure has a larger-view button (got ${k:-0}, need >= 1)" "" ge "${k:-0}" 1
  for ((i = 0; i < ${k:-0}; i++)); do
    ev "const b = $OPENERS[$i]; b.scrollIntoView({ block: 'center' }); document.querySelectorAll('[data-zt]').forEach((e) => e.removeAttribute('data-zt')); b.setAttribute('data-zt', ''); return 1" >/dev/null
    ab click '[data-zt]' >/dev/null 2>&1
    until_true "document.querySelector('dialog:modal')" >/dev/null
    until_true "document.querySelector('dialog:modal img').naturalWidth > 0" >/dev/null
    if [ "$how" = sideways ]; then
      check "$w #$i: the image is wider than the panel, so there is something to scroll" "" eq "$(ev "const s = document.querySelector('dialog:modal .overflow-auto'); return s.scrollWidth > s.clientWidth")" true
      ev "const s = document.querySelector('dialog:modal .overflow-auto'); s.scrollLeft = 300; return 1" >/dev/null
      check "$w #$i: with the image scrolled 300px sideways Close is inside the viewport and 44px high (#304)" "" eq "$(ev "const s = document.querySelector('dialog:modal .overflow-auto'); await new Promise((r) => setTimeout(r, 100)); const r = [...document.querySelectorAll('dialog:modal button')].find((b) => b.textContent === 'Close').getBoundingClientRect(); return s.scrollLeft > 0 && r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight && r.height >= 44")" true
    else
      check "$w #$i: the image is taller than the panel, so there is something to scroll" "" eq "$(ev "const s = document.querySelector('dialog:modal .overflow-auto'); return s.scrollHeight > s.clientHeight")" true
      ev "window.__y0 = scrollY; return 1" >/dev/null
      ab mouse move $((w / 2)) $((h / 2)) >/dev/null 2>&1
      ab mouse wheel 400 >/dev/null 2>&1
      check "$w #$i: a wheel over the panel scrolls the panel and not the page (#303)" "" eq "$(until_true "document.querySelector('dialog:modal .overflow-auto').scrollTop > 0 && scrollY === window.__y0")" true
    fi
    ab press Escape >/dev/null 2>&1
    until_true "!document.querySelector('dialog:modal')" >/dev/null
  done
}
zoom_checks 375 812
zoom_checks 1440 900
scroll_checks 375 812 sideways
scroll_checks 1280 500 wheel

# --- shot: the first code morph, then the error count --------------------------------------------------------------------------
open_page 1440 900
ev "$MORPH[0].scrollIntoView({ block: 'center' }); return 1" >/dev/null
until_true "Math.abs($MORPH[0].getBoundingClientRect().top + $MORPH[0].getBoundingClientRect().height / 2 - innerHeight / 2) < 4" >/dev/null
ab screenshot "$SHOTS_DIR/$SLUG-piece.png" >/dev/null 2>&1
check "shot written" "" test -s "$SHOTS_DIR/$SLUG-piece.png"

exit $failed
