#!/usr/bin/env bash
# E02 breadcrumbs (#2, E02-REQ-15): AC-1 click each crumb, AC-2 aria-current, AC-3 a long title at 375, plus the story's UX
# laws (Fitts: every crumb 44px; mental model: the trail matches the page) and the ring, hover and motion rules.
# The fixtures hold no long title, so this script builds its own content folder (the fixtures plus one long-named series
# and one long-titled Article) and the server runs on it:
#   bash tests/e2e/e02-breadcrumbs.sh prepare           # writes scratch/e02-breadcrumbs-content, prints nothing else
#   CONTENT_DIR=scratch/e02-breadcrumbs-content npm run dev -- -p 3101      (a production build + next start works as well)
#   bash tests/e2e/e02-breadcrumbs.sh                   # the checks
# Env: BASE_URL (default http://localhost:3101), SHOTS_DIR (default results/e02/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

CONTENT_OUT="scratch/e02-breadcrumbs-content"
LONG_TITLE="Moving four years of trade tick data from a vendor feed into a lake and what broke on the way"
LONG_SERIES="Data engineering pipelines built from real repository material"
if [ "${1:-}" = prepare ]; then
  rm -rf "$CONTENT_OUT" && mkdir -p "$CONTENT_OUT" && cp -r tests/fixtures/content/. "$CONTENT_OUT/" || exit 1
  printf -- '---\ntitle: %s\ndescription: A series with a very long name.\ncall_letters: LNG\nstock: lime\nmembers:\n  - slug: long-title\n---\n' "$LONG_SERIES" >"$CONTENT_OUT/series/long-series.md"
  sed -e "s/^title: .*/title: $LONG_TITLE/" -e 's/^series: .*/series: long-series/' tests/fixtures/content/writing/first-post.mdx >"$CONTENT_OUT/writing/long-title.mdx"
  echo "prepared $CONTENT_OUT"
  exit 0
fi

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e02/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e02-crumbs-$$)"
ARTICLE=/writing/uj1-fixture
LONG=/writing/long-title
NAV="nav[aria-label=Breadcrumb]"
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
trap 'ab close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <path> <width> <height> [light|dark] [reduced-motion]: a new page load at that size, waiting for the crumbs
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" "$3" >/dev/null 2>&1
  ab set media "${4:-light}" ${5:-} >/dev/null 2>&1
  ab console --clear >/dev/null 2>&1
  ab errors --clear >/dev/null 2>&1
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait --fn "!!document.querySelector('$NAV a')" >/dev/null 2>&1
}
console_errors() {
  local c e
  c="$(ab console 2>/dev/null | grep -c '^\[error\]')"
  e="$(ab errors --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{process.stdout.write(String(JSON.parse(s).data.errors.length))}catch(e){process.stdout.write('0')}})")"
  echo $((c + e))
}
at_path() { ab wait --fn "location.pathname==='$1'" >/dev/null 2>&1; ev "return location.pathname"; }
tab_to_crumb() { # keyboard-focus crumb number $1 (1-based) the way a reader does
  for _ in $(seq 1 40); do
    ab press Tab >/dev/null 2>&1
    [ "$(ev "const a=document.activeElement;return !!a&&a.matches('$NAV a')&&[...document.querySelectorAll('$NAV a')].indexOf(a)===$(($1 - 1))")" = true ] && return 0
  done
  return 1
}

# --- preflight: both pages answer, i.e. the server runs on the prepared content --------------------------------------------
for p in "$ARTICLE" "$LONG"; do
  code="$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL$p")"
  if [ "$code" != 200 ]; then echo "FAIL preflight: $BASE_URL$p answers $code. Run 'prepare' and start the server on CONTENT_DIR=$CONTENT_OUT (header of this file)."; exit 1; fi
done
echo "PASS preflight: both pages answer 200"

# --- the server HTML alone already holds three working links, the last one current (no script needed) -----------------------
html="$(curl -s "$BASE_URL$ARTICLE" | tr '\n' ' ')"
navhtml="$(printf '%s' "$html" | grep -o "<nav[^>]*aria-label=\"Breadcrumb\"[^>]*>.*" | sed 's#</nav>.*##')"
check "server HTML: three links in the crumb nav" "$navhtml" eq "$(printf '%s' "$navhtml" | grep -o '<a ' | wc -l | tr -d ' ')" 3
check "server HTML: hrefs are /, /series/pipelines, /writing/uj1-fixture" "" eq "$(printf '%s' "$navhtml" | grep -o 'href="[^"]*"' | tr '\n' ' ')" 'href="/" href="/series/pipelines" href="/writing/uj1-fixture" '

# --- AC-1: click each crumb, land on its route ----------------------------------------------------------------------------
# /series/<slug> has no page until E04, so for that crumb the check is the URL it lands on, not the page behind it.
want=("/" "/series/pipelines" "$ARTICLE")
name=(Home Series Article)
for i in 0 1 2; do
  fresh "$ARTICLE" 1280 800
  ab click "$NAV li:nth-child($((i + 1))) a" >/dev/null 2>&1
  check "AC-1 click ${name[$i]} lands on ${want[$i]}" "got $(ev 'return location.pathname')" eq "$(at_path "${want[$i]}")" "${want[$i]}"
done
# Back restores the article and its crumbs.
fresh "$ARTICLE" 1280 800
ab click "$NAV li:nth-child(1) a" >/dev/null 2>&1
at_path / >/dev/null
ab back >/dev/null 2>&1
ab wait --fn "!!document.querySelector('$NAV a')" >/dev/null 2>&1
check "AC-1 Back from Home restores the article with three crumbs" "" eq "$(ev "return location.pathname+'|'+document.querySelectorAll('$NAV a').length")" "$ARTICLE|3"
# Keyboard: Tab to the series crumb, Enter.
fresh "$ARTICLE" 1280 800
tab_to_crumb 2 || echo "FAIL the series crumb is not reachable by Tab"
ab press Enter >/dev/null 2>&1
check "AC-1 Tab to Series then Enter lands on /series/pipelines" "" eq "$(at_path /series/pipelines)" /series/pipelines

# --- AC-2: aria-current="page" on the last crumb only ---------------------------------------------------------------------
fresh "$ARTICLE" 1280 800
check "AC-2 exactly one crumb has aria-current=page, the last one" "$(ev "return [...document.querySelectorAll('$NAV a')].map((a)=>a.getAttribute('aria-current')).join(',')")" \
  eq "$(ev "return [...document.querySelectorAll('$NAV a')].map((a)=>a.getAttribute('aria-current')).join(',')")" ",,page"
check "AC-2 the current crumb is a link to this very page" "" eq "$(ev "return document.querySelector('$NAV a[aria-current=page]').pathname")" "$ARTICLE"
check "crumbs: separators are hidden from assistive tech, the list is an ol of 3" "" eq "$(ev "const n=document.querySelector('$NAV');return n.querySelectorAll('ol > li').length+'|'+[...n.querySelectorAll('svg')].every((s)=>s.getAttribute('aria-hidden')==='true')")" "3|true"
check "crumbs: current is gray-12 (text), the others gray-11 (text-secondary)" "" eq "$(ev "const a=[...document.querySelectorAll('$NAV a')].map((x)=>getComputedStyle(x).color);return String(a[2]===getComputedStyle(document.body).color&&a[0]===a[1]&&a[0]!==a[2])")" true
check "sourcetms 10.3 D3: every crumb is 14px/21px (text-ui)" "" eq "$(ev "return [...new Set([...document.querySelectorAll('$NAV li')].map((l)=>getComputedStyle(l).fontSize+'/'+getComputedStyle(l).lineHeight))].join(',')")" "14px/21px"
check "crumbs: every link carries data-press (the 0.97 press from the shared rule)" "" eq "$(ev "return document.querySelectorAll('$NAV a[data-press]').length")" 3

# --- UX / INV-6 (Fitts): every crumb at least 44x44 at 375 and 1280, and the whole box is the hit area -----------------------
read -r -d '' HIT <<'JS'
const links = [...document.querySelectorAll('nav[aria-label=Breadcrumb] a')];
return links.map((a) => {
  const r = a.getBoundingClientRect();
  const pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 3, r.top + 3], [r.right - 3, r.top + 3], [r.left + 3, r.bottom - 3], [r.right - 3, r.bottom - 3]];
  const hits = pts.filter(([x, y]) => { const e = document.elementFromPoint(x, y); return e === a || a.contains(e); }).length;
  return Math.round(r.width) + 'x' + Math.round(r.height) + ':' + hits + '/5';
}).join(' ') + '|hscroll=' + (document.documentElement.scrollWidth > innerWidth);
JS
for spec in "$ARTICLE 1280" "$ARTICLE 375" "$LONG 375" "$LONG 320"; do
  set -- $spec
  fresh "$1" "$2" 812
  got="$(printf '%s' "$HIT" | ev)"
  ok=1
  for dim in $(echo "${got%%|*}" | tr ' ' '\n' | cut -d: -f1); do
    w="${dim%x*}"; h="${dim#*x}"
    ge "$w" 44 && ge "$h" 44 || ok=0
  done
  check "INV-6 $1 at $2 wide: every crumb is at least 44x44 ($got)" "" eq "$ok" 1
  check "INV-6 $1 at $2 wide: five sampled points of each crumb hit it" "$got" eq "$(echo "${got%%|*}" | grep -o ':[0-9]/5' | tr -d '\n')" ":5/5:5/5:5/5"
  check "no horizontal scroll at $2 on $1" "$got" eq "${got##*|}" "hscroll=false"
done

# The row keeps the plain-text stub's height, so the header does not move (44px, one line, short title).
for w in 375 1280; do
  fresh "$ARTICLE" "$w" 812
  check "the crumb row is 44px high at $w (same footprint as the stub)" "" eq "$(ev "return Math.round(document.querySelector('$NAV').getBoundingClientRect().height)")" 44
done

# --- AC-3: 375px, long series and long title: one line, middle truncation, nothing wider than the screen ---------------------
read -r -d '' TRUNC <<'JS'
const nav = document.querySelector('nav[aria-label=Breadcrumb]');
const lis = [...nav.querySelectorAll('ol > li')];
const links = lis.map((l) => l.querySelector('a'));
const navR = nav.getBoundingClientRect();
const last = links[2];
const vis = last.querySelector('[aria-hidden=true]');
const [head, tail] = vis.children;
const title = last.querySelector('.sr-only').textContent;
const series = links[1].querySelector('span');
const inside = (el) => { const r = el.getBoundingClientRect(); return r.left >= navR.left - 1 && r.right <= navR.right + 1 && r.width > 0; };
const rows = new Set(lis.map((l) => Math.round(l.getBoundingClientRect().top)));
return [
  'oneLine=' + (rows.size === 1),
  'headCut=' + (head.scrollWidth > head.clientWidth),
  'headEllipsis=' + (getComputedStyle(head).textOverflow === 'ellipsis'),
  'tailShown=' + (!!tail && inside(tail)),
  'tailIsEnd=' + (!!tail && title.endsWith(tail.textContent)),
  'seriesCut=' + (series.scrollWidth > series.clientWidth),
  'homeWhole=' + (links[0].querySelector('span').scrollWidth <= links[0].querySelector('span').clientWidth),
  'allInside=' + links.every(inside),
  'hscroll=' + (document.documentElement.scrollWidth > innerWidth),
].join(';');
JS
for w in 375 320; do
  fresh "$LONG" "$w" 812
  got="$(printf '%s' "$TRUNC" | ev)"
  check "AC-3 long title at $w: the row stays on one line" "$got" eq "$(echo "$got" | grep -o 'oneLine=[a-z]*')" "oneLine=true"
  check "AC-3 long title at $w: the title is cut in the middle (head ellipsis, tail shown, tail is the real end)" "$got" eq "$(echo "$got" | grep -o 'headCut=[a-z]*;headEllipsis=[a-z]*;tailShown=[a-z]*;tailIsEnd=[a-z]*')" "headCut=true;headEllipsis=true;tailShown=true;tailIsEnd=true"
  check "AC-3 long series name at $w: cut at its end, Home stays whole, every crumb inside the nav" "$got" eq "$(echo "$got" | grep -o 'seriesCut=[a-z]*;homeWhole=[a-z]*;allInside=[a-z]*')" "seriesCut=true;homeWhole=true;allInside=true"
  check "AC-3 no horizontal scroll at $w" "$got" eq "$(echo "$got" | grep -o 'hscroll=[a-z]*')" "hscroll=false"
done
fresh "$LONG" 375 812
check "the full title is the crumb's accessible name (the split copy is aria-hidden)" "" eq "$(ev "return document.querySelector('$NAV a[aria-current=page]').querySelector('.sr-only').textContent")" "$(grep -o 'LONG_TITLE="[^"]*"' "$0" | head -1 | sed 's/LONG_TITLE="//;s/"$//')"
check "the full title is in the link's title attribute (hover shows it)" "" eq "$(ev "return document.querySelector('$NAV a[aria-current=page]').title")" "$(grep -o 'LONG_TITLE="[^"]*"' "$0" | head -1 | sed 's/LONG_TITLE="//;s/"$//')"
ab screenshot "$SHOTS_DIR/breadcrumbs-ours-long-375.png" >/dev/null 2>&1

# From 768px the row wraps instead (no middle cut), still inside the column and the page.
for w in 768 1280; do
  fresh "$LONG" "$w" 800
  got="$(ev "const n=document.querySelector('$NAV');const a=n.querySelector('a[aria-current=page]');const head=a.querySelector('[aria-hidden=true] > span');return 'overflow='+getComputedStyle(head).overflowX+';wraps='+getComputedStyle(head).whiteSpace+';inside='+(a.getBoundingClientRect().right<=document.querySelector('article').getBoundingClientRect().right+1)+';hscroll='+(document.documentElement.scrollWidth>innerWidth)")"
  check "at $w the long title is not cut (overflow visible, wraps), stays inside the column, the page does not scroll sideways" "$got" eq "$got" "overflow=visible;wraps=normal;inside=true;hscroll=false"
done

# --- focus ring: 2px solid, contrast >= 3, in both themes, incl. a hard load with the stored theme --------------------------
read -r -d '' RING <<'JS'
const s = document.activeElement;
const cs = getComputedStyle(s);
const lum = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map(Number).map((x) => { x /= 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
return cs.outlineStyle + ' ' + cs.outlineWidth + ' ratio=' + ratio(cs.outlineColor, getComputedStyle(document.body).backgroundColor).toFixed(1);
JS
ring() { # ring <label> <os media> <stored theme or none>
  fresh "$ARTICLE" 1280 800 "$2"
  if [ "$3" != none ]; then ev "localStorage.setItem('theme','$3');return 'ok'" >/dev/null; ab reload >/dev/null 2>&1; ab wait --load load >/dev/null 2>&1; ab wait --fn "!!document.querySelector('$NAV a')" >/dev/null 2>&1; fi
  tab_to_crumb 1
  got="$(printf '%s' "$RING" | ev)"
  r="${got##*ratio=}"
  check "focus ring on a crumb, $1: 2px solid ($got)" "" eq "$(echo "$got" | grep -c '^solid 2px')" 1
  check "focus ring contrast >= 3, $1" "$got" ge "$r" 3
}
ring "light OS, nothing stored" light none
ring "dark OS, nothing stored" dark none
ring "dark OS, hard load with stored light" dark light
ring "light OS, hard load with stored dark" light dark
ev "localStorage.removeItem('theme');return 'ok'" >/dev/null
fresh "$ARTICLE" 1440 900 light
tab_to_crumb 1
ab screenshot "$SHOTS_DIR/breadcrumbs-ours-focus-1440.png" >/dev/null 2>&1

# --- issue 192: a crumb's ring (link box grown by outline width + offset) never touches a chevron, every crumb, both themes ----
ring_clear() { # ring_clear <theme>
  fresh "$ARTICLE" 1440 900 "$1"
  local i got
  for i in 1 2 3; do
    tab_to_crumb "$i"
    got="$(ev "const a=document.activeElement,s=getComputedStyle(a),g=parseFloat(s.outlineWidth)+parseFloat(s.outlineOffset),r=a.getBoundingClientRect(),v=[...document.querySelectorAll('$NAV svg')];const hit=v.filter((c)=>{const k=c.getBoundingClientRect();return k.left<r.right+g&&k.right>r.left-g&&k.top<r.bottom+g&&k.bottom>r.top-g}).length;return v.length+'|'+hit")"
    check "192 crumb $i ring clears every chevron ($1): chevrons|touched=$got" "" eq "$got" "2|0"
  done
}
ring_clear light
ring_clear dark

# --- hover: colour goes gray-11 -> gray-12 on the site's 150ms curve; reduced motion is instant --------------------------------
fresh "$ARTICLE" 1280 800 light
check "hover transition is 150ms on the site curve" "$(ev "const c=getComputedStyle(document.querySelector('$NAV a'));return c.transitionDuration+' '+c.transitionTimingFunction")" \
  eq "$(ev "const c=getComputedStyle(document.querySelector('$NAV a'));return c.transitionDuration+' '+c.transitionTimingFunction")" "0.15s cubic-bezier(0.23, 1, 0.32, 1)"
before="$(ev "return getComputedStyle(document.querySelector('$NAV a')).color")"
ab hover "$NAV li:nth-child(1) a" >/dev/null 2>&1
ab wait --fn "getComputedStyle(document.querySelector('$NAV a')).color!=='$before'" >/dev/null 2>&1
check "hover turns the crumb to the text colour" "was $before" eq "$(ev "return getComputedStyle(document.querySelector('$NAV a')).color===getComputedStyle(document.body).color")" true
ab screenshot "$SHOTS_DIR/breadcrumbs-ours-hover-1280.png" >/dev/null 2>&1
fresh "$ARTICLE" 1280 800 light reduced-motion
check "reduced motion: no colour transition on a crumb" "" eq "$(ev "return getComputedStyle(document.querySelector('$NAV a')).transitionDuration")" "0s"

# --- evidence ---------------------------------------------------------------------------------------------------------------
fresh "$ARTICLE" 1440 900 light
check "no console errors on the article at 1440" "" eq "$(console_errors)" 0
ab screenshot "$SHOTS_DIR/breadcrumbs-ours-default-1440.png" >/dev/null 2>&1
fresh "$ARTICLE" 375 812 light
ab screenshot "$SHOTS_DIR/breadcrumbs-ours-default-375.png" >/dev/null 2>&1
# Dark twins: the demo's study shots are dark, so the side-by-side (AC-4) compares like with like.
fresh "$ARTICLE" 1440 900 dark
ab screenshot "$SHOTS_DIR/breadcrumbs-ours-default-1440-dark.png" >/dev/null 2>&1
fresh "$ARTICLE" 375 812 dark
ab screenshot "$SHOTS_DIR/breadcrumbs-ours-default-375-dark.png" >/dev/null 2>&1
echo "info  shots in $SHOTS_DIR (breadcrumbs-ours-*)"

echo "---"
if [ "$failed" = 0 ]; then echo "E02 breadcrumbs: all checks PASS"; else echo "E02 breadcrumbs: FAIL"; fi
exit "$failed"
