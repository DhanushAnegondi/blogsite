#!/usr/bin/env bash
# E02 article end card (#55): AC-3 the QSL card follows the last paragraph and the source list with the frontmatter's
# fields, AC-4 Tab order Next read then Back to {series}, plus 44px targets at 375 and 1280, no horizontal scroll at 320
# and the focus ring in both themes. Needs a PRODUCTION server on the fixtures:
#   CONTENT_DIR=tests/fixtures/content npm run build && CONTENT_DIR=tests/fixtures/content npx next start -p 3102
# Env: BASE_URL (the slot port, e.g. http://localhost:3102), SHOTS_DIR (default results/e02/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3104}"
SHOTS_DIR="${SHOTS_DIR:-results/e02/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e02-endcard)"
ARTICLE=/writing/uj1-fixture
# The fixtures' newest published article of another series than pipelines (third-post, papers, 2026-11-20; the newer
# not-humanized one is not public). The fixture article is not listed in pipelines.md: Ch 4 OF 4 after 3 listed members.
NEXT_SLUG=third-post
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
ge() { awk -v a="$1" -v b="$2" 'BEGIN{exit !(a>=b)}'; }
shot() { # shot <file>: the card centred in the viewport, then a screenshot
  ev "document.querySelector('section[aria-label=\"End of article\"]').scrollIntoView({ block: 'center', behavior: 'instant' }); return 1" >/dev/null
  ab screenshot "$SHOTS_DIR/$1" >/dev/null 2>&1
}
trap 'ab close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <path> <width> <height> [dark]: a new page load at that size, waiting for the end card
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" "$3" >/dev/null 2>&1
  ab set media "${4:-light}" >/dev/null 2>&1
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait --fn "document.querySelector('section[aria-label=\"End of article\"] figure')" >/dev/null 2>&1
}

headers="$(curl -s -D - -o /dev/null "$BASE_URL$ARTICLE" 2>/dev/null | tr -d '\r')"
if ! printf '%s' "$headers" | grep -qi '^HTTP/.* 200'; then echo "FAIL preflight: $BASE_URL$ARTICLE is not 200. Build and start on CONTENT_DIR=tests/fixtures/content (header of this file)."; exit 1; fi
echo "PASS preflight: $BASE_URL$ARTICLE answers 200"

# --- AC-3: DOM order and the card's fields ------------------------------------------------------------------------------
fresh "$ARTICLE" 1280 800
read -r -d '' CARD <<'JS'
const card = document.querySelector('section[aria-label="End of article"]');
const body = document.querySelector('[data-article-body]');
const sources = document.querySelector('section[aria-label="Sources"]');
const lastP = [...body.querySelectorAll(':scope > p')].pop();
const after = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
const cap = card.querySelector('figcaption').textContent;
const minRead = ([...document.querySelectorAll('header p')].map((p) => p.textContent.match(/(\d+) min read/)).find(Boolean) || [])[1];
return [
  'afterP=' + after(lastP, card), 'afterSources=' + after(sources, card), 'inArticle=' + !!card.closest('article'),
  'sig=' + ((cap.match(/Ur Sig (\d+) MIN/) || [])[1] === minRead && Number(minRead) >= 1),
  'call=' + cap.includes('PIP-4'), 'freq=' + cap.includes('Freq 2026.11.21'), 'ch=' + cap.includes('Ch 4 OF 4'), 'end=' + cap.includes('Remarks END OF SERIES'),
  'imgs=' + card.querySelectorAll('svg[role="img"]').length,
].join(';');
JS
got="$(printf '%s' "$CARD" | ev)"
check "AC-3 the card follows the last paragraph and the source list, inside the article, fields match the fixture" "$got" eq "$got" "afterP=true;afterSources=true;inArticle=true;sig=true;call=true;freq=true;ch=true;end=true;imgs=1"
check "AC-3 one Next read link, to the newest article of another series ($NEXT_SLUG)" "" eq "$(ev "return [...document.querySelectorAll('section[aria-label=\"End of article\"] a')].filter((a) => a.textContent.startsWith('Next read')).map((a) => a.getAttribute('href')).join(',')")" "/writing/$NEXT_SLUG"
shot i55-endcard-1280.png

# --- AC-4: Tab order, from the source list ------------------------------------------------------------------------------
# The fixture's source is a private repo (no link), so start from a click on the Sources heading: Tab then moves to the
# first focusable after it. When the list has links, the last one is focused instead.
read -r -d '' START <<'JS'
const links = document.querySelectorAll('section[aria-label="Sources"] a');
if (links.length) { links[links.length - 1].focus(); return 'link'; }
return 'heading';
JS
if [ "$(printf '%s' "$START" | ev)" = heading ]; then ab click 'section[aria-label="Sources"] h2' >/dev/null 2>&1; fi
ab press Tab >/dev/null 2>&1
first="$(ev "return document.activeElement.textContent.trim().replace(/\\s+/g,' ')")"
ab press Tab >/dev/null 2>&1
second="$(ev "return document.activeElement.textContent.trim().replace(/\\s+/g,' ')")"
check "AC-4 Tab from the source list reaches Next read first ($first)" "" eq "$(echo "$first" | grep -c '^Next read')" 1
check "AC-4 the next Tab reaches Back to Pipelines ($second)" "" eq "$second" "Back to Pipelines"

# --- 44px targets at 375 and 1280, no horizontal scroll at 320 ----------------------------------------------------------------
for w in 375 1280; do
  fresh "$ARTICLE" "$w" 812
  check "targets >= 44px tall at $w" "" eq "$(ev "return [...document.querySelectorAll('section[aria-label=\"End of article\"] a')].length === 2 && [...document.querySelectorAll('section[aria-label=\"End of article\"] a')].every((a) => a.getBoundingClientRect().height >= 44 && a.getBoundingClientRect().width >= 44)")" true
  [ "$w" = 375 ] && shot i55-endcard-375.png
done
fresh "$ARTICLE" 320 700
check "no horizontal scroll at 320" "" eq "$(ev "return document.documentElement.scrollWidth <= innerWidth")" true

# --- focus ring on both links, both themes -----------------------------------------------------------------------------------
for theme in light dark; do
  fresh "$ARTICLE" 1280 800 "$theme"
  got="$(ev "const out = []; for (const a of document.querySelectorAll('section[aria-label=\"End of article\"] a')) { a.focus({ focusVisible: true }); const cs = getComputedStyle(a); out.push(cs.outlineStyle + ' ' + cs.outlineWidth); } return out.join(',')")"
  check "focus ring on both links, $theme: 2px solid ($got)" "" eq "$got" "solid 2px,solid 2px"
done

exit $failed
