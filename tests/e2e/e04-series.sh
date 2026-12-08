#!/usr/bin/env bash
# E04 series pages (#65): AC-2 members in order with "x of n" in 44px rows on the phone, 37px on desktop, AC-3 planned row, AC-4 unknown slug is a 404,
# AC-5 the empty state, AC-6 the rail link and the article's link back land on the series, AC-7 the title staggers by transform
# (static under reduced motion), plus the story's UX laws (breadcrumbs, "in progress", no horizontal scroll at 320).
# The fixtures hold no series without a public member, so this script builds its own content folder (the fixtures plus
# series/empty.md) and a production server runs on it (AC-4 needs `next start`):
#   bash tests/e2e/e04-series.sh prepare
#   CONTENT_DIR=scratch/e04-series-content npm run build && CONTENT_DIR=scratch/e04-series-content npx next start -p 3101
#   BASE_URL=http://localhost:3101 bash tests/e2e/e04-series.sh
# Env: BASE_URL (default http://localhost:3101), SERIES (default /series/pipelines; the checks adapt to its member count),
# SHOTS_DIR (default results/e04/shots). Any other SERIES (a real one, e.g. /series/system-design-de) is checked by what its
# page must always do; the checks that need the fixture's planned row, empty series or draft print SKIP with their reason.
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

CONTENT_OUT="scratch/e04-series-content"
if [ "${1:-}" = prepare ]; then
  rm -rf "$CONTENT_OUT" && mkdir -p "$CONTENT_OUT" && cp -r tests/fixtures/content/. "$CONTENT_OUT/" || exit 1
  printf -- '---\ntitle: Empty\ndescription: A series nothing of which is public yet.\ncall_letters: EMP\nstock: lime\nmembers:\n  - planned: First planned\n  - planned: Second planned\n  - slug: wip-draft\n---\n' >"$CONTENT_OUT/series/empty.md"
  echo "prepared $CONTENT_OUT"
  exit 0
fi

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e04/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e04-series-$$)"
SERIES="${SERIES:-/series/pipelines}"
MEMBER="[data-series-member]"
LIST="main ol:not(nav ol) > li"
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
trap 'ab close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <path> <width> <height> [reduced]: a new page load at that size, waiting for the h1
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" "$3" >/dev/null 2>&1
  if [ "${4:-}" = reduced ]; then ab set media light reduced-motion >/dev/null 2>&1; else ab set media light >/dev/null 2>&1; fi
  ab console --clear >/dev/null 2>&1
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait --fn "!!document.querySelector('main h1')" >/dev/null 2>&1
}
at_path() { ab wait --fn "location.pathname==='$1'" >/dev/null 2>&1; ev "return location.pathname"; }
skip() { echo "SKIP $1"; }
FIXTURE=0; [ "$SERIES" = /series/pipelines ] && FIXTURE=1

# --- preflight: a production build on the prepared content ----------------------------------------------------------------
headers="$(curl -s -D - -o /dev/null "$BASE_URL$SERIES" 2>/dev/null | tr -d '\r')"
if ! grep -qi '^HTTP/.* 200' <<<"$headers"; then echo "FAIL preflight: $BASE_URL$SERIES is not 200. Run 'prepare', build and start on CONTENT_DIR=$CONTENT_OUT (header of this file)."; exit 1; fi
if ! grep -qi '^cache-control:.*s-maxage' <<<"$headers"; then echo "FAIL preflight: not a production build (dev server). Run next build, then next start."; exit 1; fi
echo "PASS preflight: production build on $BASE_URL"
fresh "$SERIES" 1440 900
TITLE="$(ev "return document.querySelector('main h1').textContent")"
FIRST="$(ev "return document.querySelector('[data-series-member][href]').getAttribute('href')")"
WORDS="$(wc -w <<<"$TITLE")"
echo "info  series $SERIES: title '$TITLE' ($WORDS words), first member $FIRST"

# --- AC-4: an unknown slug is the 404 page, never a render on request -----------------------------------------------------
check "AC-4 /series/nope answers HTTP 404" "" eq "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/series/nope")" 404
if [ "$FIXTURE" = 1 ]; then check "AC-4 /series/empty (a real series) answers 200" "" eq "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/series/empty")" 200; else skip "AC-4 /series/empty is the fixture's empty series"; fi

# --- AC-2: members in metadata order with "x of n", 44px rows, one list item per member -----------------------------------
read -r -d '' ROWS <<'JS'
const rows = [...document.querySelectorAll('[data-series-member]')];
const items = document.querySelectorAll('main ol:not(nav ol) > li');
return [
  'titles=' + rows.map((r) => r.querySelector('.truncate').textContent).join('|'),
  'of=' + rows.map((r) => r.lastElementChild.lastElementChild.textContent).join('|'),
  'minH=' + Math.min(...rows.map((r) => Math.round(r.getBoundingClientRect().height))),
  'items=' + items.length,
  'itemsAreRows=' + [...items].every((li) => li.children.length === 1 && li.firstElementChild.matches('[data-series-member]')),
  'hscroll=' + (document.documentElement.scrollWidth > innerWidth),
].join(';');
JS
kv() { printf '%s' "$got" | tr ';' '\n' | awk -F= -v k="$1" '$1==k{print substr($0, length(k)+2)}'; }
for w in 1440 375; do
  fresh "$SERIES" "$w" 812
  got="$(printf '%s' "$ROWS" | ev)"
  echo "info  $w: $got"
  n="$(kv items)"
  if [ "$FIXTURE" = 1 ]; then want_titles="First post|Second post|Idempotent loads"; want_of="1 of 3|2 of 3|3 of 3"; want_items=3
  else want_titles="$(kv titles)"; want_of="$(seq 1 "$n" | sed "s/$/ of $n/" | paste -sd'|')"; want_items="$n"; fi
  check "AC-2 $w members in metadata order" "got $(kv titles)" eq "$(kv titles)|$([ -n "$(kv titles)" ] && [ "$n" -ge 1 ] && echo ok)" "$want_titles|ok"
  check "AC-2 $w x of n reads 1 of n .. n of n" "got $(kv of)" eq "$(kv of)" "$want_of"
  want=$([ "$w" = 375 ] && echo 44 || echo 37) # the phone keeps the 44px target; desktop rows are the index's 37px (#214)
  check "AC-2 $w every row is at least ${want}px high (Fitts)" "got $(kv minH)" eq "$([ "$(kv minH)" -ge "$want" ] && echo ok)" ok
  check "AC-2 $w the list has one item per member and nothing else" "items $(kv items) rows $(kv itemsAreRows)" eq "$(kv items)|$(kv itemsAreRows)" "$want_items|true"
  check "design.md $w no horizontal scroll" "" eq "$(kv hscroll)" false
done
fresh "$SERIES" 1440 900
ab screenshot "$SHOTS_DIR/series-pipelines-1440.png" >/dev/null 2>&1
fresh "$SERIES" 375 812
ab screenshot "$SHOTS_DIR/series-pipelines-375.png" >/dev/null 2>&1

# --- #214: desktop member rows keep the index row pitch (the row is the hit area), the phone keeps 44px ------------------
# offsetTop, not the rect: a row still rising carries a transform. Needs at least 2 rows, else NaN fails the check.
pitch() { # pitch <selector>: the mean distance between consecutive rows, in px
  ev "const t = [...document.querySelectorAll('$1')].map((e) => e.offsetTop);
return t.length >= 2 ? (t.at(-1) - t[0]) / (t.length - 1) : 'NaN'"
}
within1() { awk -v a="$1" -v b="$2" 'BEGIN { d = a - b; exit !(a == a + 0 && b == b + 0 && d <= 1 && d >= -1) }'; }
if [ "$n" -ge 2 ]; then
  fresh / 1440 800
  index_pitch="$(pitch '[data-index-row]')"
  fresh "$SERIES" 1440 800
  member_pitch="$(pitch '[data-series-member]')"
  check "#214 1440 member row pitch equals the index row pitch within 1px" "index $index_pitch, member $member_pitch" within1 "$member_pitch" "$index_pitch"
  fresh "$SERIES" 375 812
  member_pitch="$(pitch '[data-series-member]')"
  check "#214 375 member rows keep a 44px pitch" "member $member_pitch" within1 "$member_pitch" 44
else skip "#214 member row pitch needs 2 rows, $SERIES has $n"; fi

# --- AC-3: the planned row is a plain div with a static dashed #e07a12 square and the word "planned" ----------------------
read -r -d '' PLANNED <<'JS'
const p = document.querySelector('[data-series-member][data-planned]');
const s = p && p.querySelector('[data-status]');
const c = s && getComputedStyle(s);
return [
  'tag=' + (p ? p.tagName : 'none'),
  'links=' + (p ? p.querySelectorAll('a, [href]').length + (p.hasAttribute('href') ? 1 : 0) : -1),
  'focusable=' + (p ? p.tabIndex >= 0 : 'none'),
  'word=' + (p ? /\bplanned\b/.test(p.innerText) : 'none'),
  'style=' + (c ? c.borderTopStyle : 'none'),
  'colour=' + (c ? c.borderTopColor : 'none'),
  'anims=' + (p ? p.getAnimations({ subtree: true }).length : -1),
  'count=' + document.querySelectorAll('[data-series-member][data-planned]').length,
].join(';');
JS
fresh "$SERIES" 1440 800
got="$(printf '%s' "$PLANNED" | ev)"
echo "info  planned: $got"
if [ "$FIXTURE" = 1 ] || [ "$(kv count)" != 0 ]; then
check "AC-3 the planned row is one div, not a link" "got $(kv tag), $(kv links) links" eq "$(kv tag)|$(kv links)|$(kv count)" "DIV|0|1"
check "AC-3 the planned row cannot take focus" "" eq "$(kv focusable)" false
check "AC-3 the planned row says planned" "" eq "$(kv word)" true
check "AC-3 the shape is dashed" "got $(kv style)" eq "$(kv style)" dashed
check "AC-3 the colour is #e07a12" "got $(kv colour)" eq "$(kv colour)" "rgb(224, 122, 18)"
check "AC-3 the planned row is static (no animation)" "got $(kv anims)" eq "$(kv anims)" 0
else skip "AC-3 $SERIES has no planned row"; fi

# --- AC-5: a series with no public member shows the bloom state and every row still listed --------------------------------
read -r -d '' EMPTY <<'JS'
const e = document.querySelector('[data-empty=series]');
const rows = [...document.querySelectorAll('[data-series-member]')];
return [
  'line=' + (e ? e.querySelector('p').textContent : 'none'),
  'sticker=' + (e ? e.querySelector('img').getAttribute('src') : 'none'),
  'rows=' + rows.length,
  'linked=' + rows.filter((r) => r.hasAttribute('href') || r.querySelector('[href]')).length,
  'notPublished=' + rows.filter((r) => r.textContent.includes('Not published yet')).length,
  'draftTitle=' + document.body.textContent.includes('Work in progress'),
].join(';');
JS
if [ "$FIXTURE" = 1 ]; then
fresh /series/empty 1440 800
got="$(printf '%s' "$EMPTY" | ev)"
echo "info  empty: $got"
check "AC-5 the empty line reads 'Nothing published here yet. 3 planned.'" "got $(kv line)" eq "$(kv line)" "Nothing published here yet. 3 planned."
check "AC-5 the sticker is the bloom" "got $(kv sticker)" eq "$([[ "$(kv sticker)" == *bloom* ]] && echo ok)" ok
check "AC-5 three rows, none a link" "rows $(kv rows), linked $(kv linked)" eq "$(kv rows)|$(kv linked)" "3|0"
check "AC-5 a draft slug member reads 'Not published yet'" "got $(kv notPublished)" eq "$(kv notPublished)" 1
check "INV-15 the draft's own title is nowhere in the page" "" eq "$(kv draftTitle)" false
check "INV-15 the draft's own title is nowhere in the server HTML" "" eq "$(curl -s "$BASE_URL/series/empty" | grep -c 'Work in progress')" 0
ab screenshot "$SHOTS_DIR/series-empty-1440.png" >/dev/null 2>&1
else skip "AC-5 /series/empty is the fixture's empty series"; fi

# --- AC-6: the rail link and the article's link back to the series land on the series ------------------------------------------------
fresh / 1440 800
ab click "[data-rail] a[href=\"$SERIES\"]" >/dev/null 2>&1
check "AC-6 the rail series link lands on $SERIES" "" eq "$(at_path "$SERIES")" "$SERIES"
ab wait --fn "!!document.querySelector('main h1')" >/dev/null 2>&1
check "AC-6 ...with the $TITLE page" "" eq "$(ev "return document.querySelector('main h1').textContent")" "$TITLE"
fresh "$FIRST" 1440 800
ab click "main a[href=\"$SERIES\"]" >/dev/null 2>&1 # the end card's "Back to" link: article pages have no breadcrumbs since issue 251
check "AC-6 the article's link back to the series lands on $SERIES" "" eq "$(at_path "$SERIES")" "$SERIES"
ab wait --fn "!!document.querySelector('main h1')" >/dev/null 2>&1
check "AC-6 ...with the $TITLE page" "" eq "$(ev "return document.querySelector('main h1').textContent")" "$TITLE"

# --- AC-7: the title words rise by transform; static under reduced motion -----------------------------------------------
# Replay = remove the animation and put it back, so the keyframes start again and getAnimations() lists them (a finished
# backwards-fill animation is no longer listed, so the load itself cannot be read; same probe as e02-stagger.sh).
read -r -d '' STAGGER <<'JS'
const words = [...document.querySelectorAll('main h1 [data-stagger] > span')];
for (const w of words) w.style.animation = 'none';
void document.body.offsetWidth;
for (const w of words) w.style.animation = '';
const anims = document.getAnimations().filter((a) => words.includes(a.effect && a.effect.target));
const props = [...new Set(anims.flatMap((a) => a.effect.getKeyframes()).flatMap((k) => Object.keys(k)).filter((k) => !['offset', 'easing', 'composite', 'computedOffset'].includes(k)))].sort().join(',');
return 'words=' + words.length + ';anims=' + anims.length + ';props=' + props + ';text=' + document.querySelector('main h1').textContent;
JS
fresh "$SERIES" 1440 800
got="$(printf '%s' "$STAGGER" | ev)"
check "AC-7 the title word animates by transform only" "got $got" eq "$(kv words)|$(kv anims)|$(kv props)" "$WORDS|$WORDS|transform"
fresh "$SERIES" 1440 800 reduced
got="$(printf '%s' "$STAGGER" | ev)"
check "AC-7 under reduced motion the title is static" "got $got" eq "$(kv words)|$(kv anims)|$(kv text)" "$WORDS|0|$TITLE"

# --- UX laws: mental model (breadcrumbs), Zeigarnik ("in progress"), the crumb meets the h1, no scroll at 320 -----------
read -r -d '' UX <<'JS'
const nav = document.querySelector('nav[aria-label=Breadcrumb]');
const links = [...nav.querySelectorAll('a')];
const r = document.createRange();
r.selectNodeContents(links[0]);
const text = r.getBoundingClientRect().left;
const h1 = document.querySelector('main h1').getBoundingClientRect().left;
const dot = document.querySelector('main > p [data-status]');
return [
  'crumbs=' + links.map((a) => a.title).join(','),
  'current=' + links.map((a) => a.getAttribute('aria-current')).join(','),
  'dx=' + Math.abs(text - h1).toFixed(2),
  'progress=' + [...document.querySelectorAll('main > p')].some((p) => p.textContent.trim() === 'in progress' && p.getBoundingClientRect().height > 0),
  'dot=' + (dot ? getComputedStyle(dot).borderTopStyle + ' ' + getComputedStyle(dot).borderTopColor : 'none'),
  'hscroll=' + (document.documentElement.scrollWidth > innerWidth),
  'planned=' + document.querySelectorAll('[data-series-member][data-planned]').length,
].join(';');
JS
for w in 1440 375 320; do
  fresh "$SERIES" "$w" 812
  got="$(printf '%s' "$UX" | ev)"
  check "UX $w breadcrumbs read Home / $TITLE, the last one current" "got $(kv crumbs) $(kv current)" eq "$(kv crumbs)|$(kv current)" "Home,$TITLE|,page"
  check "UX $w the first crumb's text lines up with the h1 (+/-1px)" "dx $(kv dx)" eq "$(awk -v d="$(kv dx)" 'BEGIN{print (d<=1) ? "ok" : "off"}')" ok
  if [ "$FIXTURE" = 1 ] || [ "$(kv planned)" != 0 ]; then want_progress="true|dashed rgb(224, 122, 18)"; else want_progress="false|none"; fi # in progress only while a member is planned
  check "UX $w the 'in progress' line shows with its dashed dot only while a member is planned" "got $(kv progress) $(kv dot)" eq "$(kv progress)|$(kv dot)" "$want_progress"
  check "UX $w no horizontal scroll" "" eq "$(kv hscroll)" false
done

errors="$(ab console 2>/dev/null | grep -c '^\[error\]')"
check "no console errors on the series page" "$errors" eq "$errors" 0
[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
