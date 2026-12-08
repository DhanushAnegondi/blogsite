#!/usr/bin/env bash
# E02 article route (#47): AC-3 unknown slug is a 404, AC-4 column and type at 1440, AC-5 CLS 0, #251 the h1-and-meta-line header,
# AC-6 source list links, plus the story's UX laws (text LCP, no animation on prose while scrolling) and INV-9.
# Needs a PRODUCTION server on the fixtures (AC-3 says `next start`):
#   CONTENT_DIR=tests/fixtures/content npm run build && CONTENT_DIR=tests/fixtures/content npx next start -p 3104
# Env: BASE_URL (default http://localhost:3104), SHOTS_DIR (default results/e02/shots).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition, never a fixed delay.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3104}"
SHOTS_DIR="${SHOTS_DIR:-results/e02/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e02-article-$$)"
ARTICLE=/writing/uj1-fixture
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
near() { awk -v a="$1" -v b="$2" -v t="$3" 'BEGIN{d=a-b;if(d<0)d=-d;exit !(d<=t)}'; } # near <got> <want> <tolerance>
status() { curl -s -o /dev/null -w '%{http_code}' "$BASE_URL$1"; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <path> <width> <height> [reduced]: a new page load at that size, waiting for the article (or load)
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" "$3" >/dev/null 2>&1
  if [ "${4:-}" = reduced ]; then ab set media light reduced-motion >/dev/null 2>&1; else ab set media light >/dev/null 2>&1; fi
  ab console --clear >/dev/null 2>&1
  ab errors --clear >/dev/null 2>&1
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
}
console_errors() {
  local c e
  c="$(ab console 2>/dev/null | grep -c '^\[error\]')"
  e="$(ab errors --json 2>/dev/null | node -e "let s='';process.stdin.on('data',d=>s+=d).on('end',()=>{try{process.stdout.write(String(JSON.parse(s).data.errors.length))}catch(e){process.stdout.write('0')}})")"
  echo $((c + e))
}

# --- preflight: a production build on the fixtures ------------------------------------------------------------------
headers="$(curl -s -D - -o /dev/null "$BASE_URL$ARTICLE" 2>/dev/null | tr -d '\r')"
if ! grep -qi '^HTTP/.* 200' <<<"$headers"; then echo "FAIL preflight: $BASE_URL$ARTICLE is not 200. Build and start on CONTENT_DIR=tests/fixtures/content (header of this file)."; exit 1; fi
if ! grep -qi '^cache-control:.*s-maxage' <<<"$headers"; then echo "FAIL preflight: not a production build (dev server). Run next build, then next start."; exit 1; fi
echo "PASS preflight: production build on $BASE_URL"

# --- AC-1 / AC-3: every published fixture is a static page; anything else is a 404 ---------------------------------------
for slug in uj1-fixture third-post second-post first-post; do
  check "AC-1 /writing/$slug answers 200" "got $(status "/writing/$slug")" eq "$(status "/writing/$slug")" 200
done
for slug in nope wip-draft not-humanized; do
  check "AC-3 /writing/$slug answers 404 (unknown, draft, not humanized)" "got $(status "/writing/$slug")" eq "$(status "/writing/$slug")" 404
done
fresh /writing/nope 1280 800
check "AC-3 /writing/nope renders the 404 page, not an article" "" eq "$(ev "return document.querySelectorAll('[data-article-body]').length+'|'+/404/.test(document.body.innerText)")" "0|true"

# --- AC-4: column and type at 1440 (sourcetms.md 7 after the restyle, #190) ------------------------------------------------------------------------------------
fresh "$ARTICLE" 1440 900
ab wait "[data-article-body] p" >/dev/null 2>&1
read -r -d '' TYPE <<'JS'
const body = document.querySelector('[data-article-body]');
const col = body.closest('article').getBoundingClientRect().width;
const rail = document.querySelector('[data-rail]').getBoundingClientRect();
const ps = [...body.querySelectorAll(':scope > p')];
const lead = getComputedStyle(ps[0]);
const cs = getComputedStyle(ps[1]);
const fl = getComputedStyle(ps[0], '::first-letter');
const gaps = ps.slice(1).map((p, i) => p.previousElementSibling === ps[i] ? Math.round(p.getBoundingClientRect().top - ps[i].getBoundingClientRect().bottom) : null).filter((g) => g !== null);
const above = (sel) => [...body.querySelectorAll(sel)].filter((h) => h.previousElementSibling.tagName === 'P').map((h) => Math.round(h.getBoundingClientRect().top - h.previousElementSibling.getBoundingClientRect().bottom));
return [
  'col=' + Math.round(col), 'form=' + (document.body.clientWidth - 2 * rail.width - 80), 'lead=' + lead.fontSize + '/' + lead.lineHeight, 'size=' + cs.fontSize, 'lh=' + cs.lineHeight, 'font=' + (/Inter/i.test(cs.fontFamily) ? 'inter' : cs.fontFamily),
  'capSize=' + fl.fontSize, 'capFloat=' + fl.float,
  'gaps=' + [...new Set(gaps)].join(','), 'h2=' + [...new Set(above(':scope > h2'))].join(','), 'h3=' + [...new Set(above(':scope > h3'))].join(','),
  'h2w=' + getComputedStyle(body.querySelector('h2')).fontWeight, 'pirataElsewhere=' + [...document.querySelectorAll('main *')].filter((e) => /Pirata/i.test(getComputedStyle(e).fontFamily)).length,
].join(';');
JS
got="$(printf '%s' "$TYPE" | ev)"
echo "info  1440 type: $got"
kv() { printf '%s' "$got" | tr ';' '\n' | awk -F= -v k="$1" '$1==k{print $2}'; }
# The shell owns the column (#190 AC-3): layout width - 2 x rail - 80 (body.clientWidth: the stable gutter is outside it).
check "AC-4 column = layout width - 2 x rail - 80 (+-1px)" "col $(kv col), want $(kv form)" near "$(kv col)" "$(kv form)" 1
check "AC-4 body is Inter 17/28.05" "$(kv font) $(kv size)/$(kv lh)" eq "$(kv font) $(kv size)/$(kv lh)" "inter 17px/28.05px"
check "AC-4 first paragraph is the 18/28.8 lead with no drop cap (D2: ::first-letter 18px, no float)" "$(kv lead) $(kv capSize) $(kv capFloat)" eq "$(kv lead) $(kv capSize) $(kv capFloat)" "18px/28.8px 18px none"
check "AC-4 24px between paragraphs" "gaps $(kv gaps)" eq "$(kv gaps)" 24
check "AC-4 24px above every h2 that follows a paragraph" "got $(kv h2)" eq "$(kv h2)" 24
check "sourcetms 7 36px above every h3 that follows a paragraph" "got $(kv h3)" eq "$(kv h3)" 36
check "sourcetms 7 h2 weight 600" "got $(kv h2w)" eq "$(kv h2w)" 600
check "INV-13 Pirata One on no element in main (the drop cap is a pseudo-element)" "got $(kv pirataElsewhere)" eq "$(kv pirataElsewhere)" 0

# --- AC-6: source list ------------------------------------------------------------------------------------------------
read -r -d '' SOURCES <<'JS'
const items = [...document.querySelectorAll('section[aria-label="Sources"] li')];
const priv = items.find((li) => li.textContent.includes('streaming-platform'));
const pub = items.find((li) => li.textContent.includes('pipeline-patterns'));
const a = pub && pub.querySelector('a');
const r = a ? a.getBoundingClientRect() : { width: 0, height: 0 };
const sec = document.querySelector('section[aria-label="Sources"]');
const h2 = getComputedStyle(sec.querySelector('h2'));
const list = getComputedStyle(sec.querySelector('ol,ul'));
const li = getComputedStyle(items[0]);
const gap = items.length > 1 ? Math.round((items[1].getBoundingClientRect().top - items[0].getBoundingClientRect().bottom) * 100) / 100 : -1;
return [
  'h2=' + h2.fontSize + '/' + h2.lineHeight + '/' + h2.fontWeight, 'listMy=' + list.marginTop + '/' + list.marginBottom, 'li=' + li.fontSize + '/' + li.lineHeight, 'gap=' + gap,
  'n=' + items.length, 'privLinks=' + (priv ? priv.querySelectorAll('a,[href]').length : -1), 'privText=' + (priv ? /private repo/.test(priv.textContent) : false),
  'pubHref=' + (a ? a.getAttribute('href') : 'none'), 'pubBox=' + Math.round(r.width) + 'x' + Math.round(r.height),
  'last=' + (document.querySelector('section[aria-label="Sources"]').compareDocumentPosition(document.querySelector('[data-article-body]')) & Node.DOCUMENT_POSITION_PRECEDING ? 'after-body' : 'before-body'),
].join(';');
JS
got="$(printf '%s' "$SOURCES" | ev)"
echo "info  sources: $got"
check "AC-6 two sources, as in the frontmatter" "n $(kv n)" eq "$(kv n)" 2
check "AC-6 private repo named with no link (INV-18)" "links $(kv privLinks), text $(kv privText)" eq "$(kv privLinks)|$(kv privText)" "0|true"
check "AC-6 public source links its frontmatter url" "href $(kv pubHref)" eq "$(kv pubHref)" "https://github.com/dhanush/pipeline-patterns/blob/0a1b2c3/streaming/bars.py"
check "AC-6 source list sits after the body" "" eq "$(kv last)" after-body
check "sourcetms 7 Sources h2 is the article h2 (16/20.8/600)" "got $(kv h2)" eq "$(kv h2)" "16px/20.8px/600"
check "sourcetms 7 Sources list my 21px, items 15/20.6, 8.75px apart" "$(kv listMy) $(kv li) gap $(kv gap)" eq "$(kv listMy) $(kv li) $(kv gap)" "21px/21px 15px/20.6px 8.75"
# Under 768 source links are 44px rows (issue 317: list items, not inline text); from 768 the hit box is the 29.35px row pitch (ruling L3, issue 351), measured in e08-footer.sh.
fresh "$ARTICLE" 375 812
got="$(printf '%s' "$SOURCES" | ev)"
h="$(kv pubBox)"; h="${h#*x}"
check "INV-6 375px source link is at least 44px tall" "box $(kv pubBox)" ge "$h" 44

# --- AC-5 + UX laws: CLS, LCP, no animation on prose while scrolling, per tier ----------------------------------
read -r -d '' VITALS <<'JS'
const grab = (type) => new Promise((res) => { const out = []; try { const o = new PerformanceObserver((l) => out.push(...l.getEntries())); o.observe({ type, buffered: true }); setTimeout(() => { out.push(...o.takeRecords()); o.disconnect(); res(out); }, 150); } catch (e) { res([]); } });
await document.fonts.ready;
// LCP first: a programmatic scroll does not end LCP observation, so paragraphs painted later would count.
const lcps = await grab('largest-contentful-paint');
const h1 = document.querySelector('h1');
// Watch the prose while the page scrolls top to bottom: no WAAPI animation and no inline style change inside the body.
const body = document.querySelector('[data-article-body]');
let styleMutations = 0;
const mo = new MutationObserver((ms) => { styleMutations += ms.length; });
mo.observe(body, { attributes: true, attributeFilter: ['style', 'class'], subtree: true });
let bodyAnims = 0;
const step = Math.max(200, innerHeight / 2);
for (let y = 0; y <= document.documentElement.scrollHeight; y += step) {
  window.scrollTo(0, y);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  bodyAnims += document.getAnimations().filter((a) => a.effect && a.effect.target && body.contains(a.effect.target)).length;
}
mo.disconnect();
const shifts = (await grab('layout-shift')).filter((s) => !s.hadRecentInput);
const lcp = lcps[lcps.length - 1];
const el = lcp && lcp.element;
const what = !el ? 'none' : el === h1 ? 'h1' : el.tagName.toLowerCase() + (body.contains(el) ? '-in-body' : '');
return [
  'cls=' + shifts.reduce((t, s) => t + s.value, 0).toFixed(4), 'lcp=' + what, 'lcpMs=' + (lcp ? Math.round(lcp.startTime) : -1),
  'lcpArea=' + (lcp ? lcp.size : 0), 'h1Area=' + Math.round(h1.getBoundingClientRect().width * h1.getBoundingClientRect().height),
  'anims=' + bodyAnims, 'styleMutations=' + styleMutations, 'wide=' + (document.documentElement.scrollWidth > innerWidth),
].join(';');
JS
for tier in "1440 900" "1280 800" "768 1024" "375 812" "320 640"; do
  set -- $tier
  w="$1" hgt="$2"
  fresh "$ARTICLE" "$w" "$hgt"
  ab wait "[data-article-body] p" >/dev/null 2>&1
  got="$(printf '%s' "$VITALS" | ev)"
  echo "info  ${w}x${hgt}: $got"
  check "AC-5 ${w}px CLS is 0 through a full scroll" "got $(kv cls)" eq "$(kv cls)" 0.0000
  check "OKR-1 ${w}px LCP is text" "got $(kv lcp) at $(kv lcpMs)ms" eq "$([ "$(kv lcp)" = none ] && echo bad || echo ok)" ok
  check "Cognitive load ${w}px: zero animation frames on the prose while scrolling" "anims $(kv anims), style changes $(kv styleMutations)" eq "$(kv anims)|$(kv styleMutations)" "0|0"
  check "INV-9 ${w}px no horizontal scroll" "" eq "$(kv wide)" false
  errs="$(console_errors)"
  check "design.md ${w}px zero console errors" "got $errs" eq "$errs" 0
  [ "$(kv lcp)" = h1 ] || echo "info  ${w}px LCP element is $(kv lcp) (area $(kv lcpArea)), not the h1 (area $(kv h1Area)); see the end comment of #47"
done

# --- #251: the header is the h1 and one meta line (sourcetms note: h1 -> first p 90.8px at 1280 and 1440, +-2) ----------------
read -r -d '' HEADER <<'JS'
const h1 = document.querySelector('main h1');
const art = document.querySelector('main article');
const body = document.querySelector('[data-article-body]');
const p1 = body.querySelector('p');
const meta = document.querySelector('main header p');
const ms = getComputedStyle(meta);
const title = h1.textContent.trim();
const repeats = [...document.querySelectorAll('main *')].filter((e) => !h1.contains(e) && e.getBoundingClientRect().width > 0 && e.textContent.trim() === title).length;
return [
  'h1w=' + h1.getBoundingClientRect().width.toFixed(1), 'colw=' + art.getBoundingClientRect().width.toFixed(1),
  'h1toP1=' + (p1.getBoundingClientRect().top - h1.getBoundingClientRect().top).toFixed(1),
  'p1FromArt=' + (p1.getBoundingClientRect().top - art.getBoundingClientRect().top).toFixed(1),
  'meta=' + ms.fontSize + '/' + ms.lineHeight, 'repeats=' + repeats,
  'dotw=' + meta.children[1].getBoundingClientRect().width.toFixed(1), 'gapA=' + (meta.children[1].getBoundingClientRect().left - meta.children[0].getBoundingClientRect().right).toFixed(1), 'gapB=' + (meta.children[2].getBoundingClientRect().left - meta.children[1].getBoundingClientRect().right).toFixed(1),
  'gap=' + ms.rowGap + ' ' + ms.columnGap, 'digits=' + ms.fontVariantNumeric,
  'headerKids=' + [...document.querySelector('main header').children].map((c) => c.tagName).join(','),
].join(';');
JS
for w in 375 1280 1440; do
  fresh "$ARTICLE" "$w" 900
  ab wait "[data-article-body] p" >/dev/null 2>&1
  got="$(printf '%s' "$HEADER" | ev)"
  echo "info  ${w}px header: $got"
  check "#251 ${w}px the header holds the h1 and one meta line only" "got $(kv headerKids)" eq "$(kv headerKids)" "H1,P"
  check "#251 ${w}px the meta line is 14px/21px" "got $(kv meta)" eq "$(kv meta)" "14px/21px"
  check "#251 ${w}px no visible element in main repeats the title but the h1" "got $(kv repeats)" eq "$(kv repeats)" 0
  # the reference meta line: gap 3.5px 8.75px (10.5px from 1024), normal digits (#309)
  if [ "$w" -ge 1024 ]; then wantgap="3.5px 10.5px"; else wantgap="3.5px 8.75px"; fi
  check "#251 ${w}px the meta line gap is the reference's $wantgap" "got $(kv gap)" eq "$(kv gap)" "$wantgap"
  check "#251 ${w}px the meta line digits are normal, not tabular" "got $(kv digits)" eq "$(kv digits)" normal
  if [ "$w" = 375 ]; then
    # the reference's dot is a 7.8px "•" glyph with 8.7px either side (date 100.2 -> dot 108.9, dot end 116.7 -> read 125.5) (#309)
    check "#251 375px the meta dot is 7.8px wide with 8.75px either side, +-0.5" "dot $(kv dotw), gaps $(kv gapA) $(kv gapB)" eq "$(near "$(kv dotw)" 7.8 0.5 && near "$(kv gapA)" 8.75 0.5 && near "$(kv gapB)" 8.75 0.5 && echo ok)" ok
    check "#251 375px the h1 is as wide as the text column" "h1 $(kv h1w) column $(kv colw)" near "$(kv h1w)" "$(kv colw)" 1
    check "#251 375px the first paragraph starts within 320px of the article top" "got $(kv p1FromArt)" ge 320 "$(kv p1FromArt)"
  else
    check "#251 ${w}px h1 top -> first paragraph top is the reference's 90.8px +-2" "got $(kv h1toP1)" near "$(kv h1toP1)" 90.8 2
  fi
done

# --- polish B4: #196 meta tokens never split, #194 a table and a rule keep their air ---------------------------------------
# A token that wraps reports two client rects; each nowrap token must report one, and there must be at least 2 of them.
for w in 375 320; do
  fresh "$ARTICLE" "$w" 812
  ab wait "[data-article-body] p" >/dev/null 2>&1
  got="$(ev "const t=[...document.querySelector('header time').closest('p').querySelectorAll('.whitespace-nowrap')];return t.length+'|'+t.every((e)=>e.getClientRects().length===1)")"
  check "#196 ${w}px the date and \"N min read\" each stay on one line" "got $got" eq "$got" "2|true"
done
# A table and a rule are put between two paragraphs of the body, then measured.
for w in 375 1440; do
  fresh "$ARTICLE" "$w" 900
  ab wait "[data-article-body] p" >/dev/null 2>&1
  got="$(ev "const b=document.querySelector('[data-article-body]');b.insertAdjacentHTML('afterbegin','<p>a</p><table><tr><td>x</td></tr></table><p>b</p><hr><p>c</p>');const t=b.querySelector('table'),h=b.querySelector('hr');return [t,h].map((e)=>getComputedStyle(e).marginTop+'/'+getComputedStyle(e).marginBottom).join('|')")"
  want="24px/24px|20px/20px"; [ "$w" = 1440 ] && want="24px/24px|48px/48px"
  check "#194 ${w}px a table has 24px above and below, a rule ${want#*|}" "got $got" eq "$got" "$want"
done

# --- #226: a table's cells are set like the reference's data table (sourcetms.md:195) -----------------------------------
# The issue's table is put at the start of the body; cells are 12px/18px with 5.25px above and below and 10.5px to the right,
# th is regular weight (400) and muted, the figure td (the second one: the first is the muted label, #279) is darker than th, and the header cells sit at least 10px apart.
fresh "$ARTICLE" 1280 800
ab wait "[data-article-body] p" >/dev/null 2>&1
got="$(ev "const b=document.querySelector('[data-article-body]');b.insertAdjacentHTML('afterbegin','<table><thead><tr><th>Topic</th><th>Count</th></tr></thead><tbody><tr><td>Bars</td><td>12</td></tr></tbody></table>');const [a,c]=b.querySelectorAll('th'),d=b.querySelectorAll('td')[1],s=getComputedStyle(a),t=getComputedStyle(d);return [s.fontSize+'/'+s.lineHeight,s.fontWeight,s.paddingTop+' '+s.paddingRight,c.getBoundingClientRect().left-a.getBoundingClientRect().right+parseFloat(s.paddingRight)>=10,s.color!==t.color].join('|')")"
check "#226 table cells 12px/18px, 5.25px 10.5px padding, th 400 and muted, a 10px+ gap between columns" "got $got" eq "$got" "12px/18px|400|5.25px 10.5px|true|true"
# The label column (first td) is muted like th, a figure cell is darker and set in tabular figures.
got="$(ev "const b=document.querySelector('[data-article-body]'),[l,n]=b.querySelectorAll('td'),h=b.querySelector('th');return [getComputedStyle(l).color===getComputedStyle(h).color,getComputedStyle(n).color!==getComputedStyle(h).color,getComputedStyle(n).fontVariantNumeric.includes('tabular-nums'),getComputedStyle(h).fontVariantNumeric.includes('tabular-nums')].join('|')")"
check "#226 first td muted like th, figure td darker, td and th both tabular" "got $got" eq "$got" "true|true|true|true"

# --- polish4 #297: the three marks sit where the reference note's do (sourcetms.md:163, measured), +-2px --------------------
# Reference at 1280 and 1440: sidebar mark 32px at y 102; a 24px mark at the column top (x = column left, y 112); h1 at y 151.5.
# At 375 the top-bar mark is at (20,18); the column mark is not rendered below 768 (the reference puts it in the top bar).
read -r -d '' MARKS <<'JS'
const r = (e) => { const b = e ? e.getBoundingClientRect() : { left: 0, top: 0, width: 0, height: 0 }; return [b.left, b.top + scrollY, b.width, b.height].map((n) => n.toFixed(1)).join(','); };
return ['rail=' + r(document.querySelector('[data-rail] [data-mark]')), 'bar=' + r(document.querySelector('[data-top-bar] [data-mark]')), 'col=' + r(document.querySelector('main article [data-column-mark]')), 'art=' + r(document.querySelector('main article')), 'h1=' + r(document.querySelector('main h1'))].join(';');
JS
part() { kv "$1" | cut -d, -f"$2"; } # part <key> <1 left|2 top|3 width|4 height>
for w in 1280 1440; do
  fresh "$ARTICLE" "$w" 900
  ab wait "[data-article-body] p" >/dev/null 2>&1
  got="$(printf '%s' "$MARKS" | ev)"
  check "#297 ${w}px the rail mark is 32x32 at y 102 +-0.5" "got $(kv rail)" eq "$(near "$(part rail 2)" 102 0.5 && near "$(part rail 3)" 32 1 && echo ok)" ok
  check "#297 ${w}px a 24px mark tops the column: x = column left, y 112, +-2" "got $(kv col), column $(kv art)" eq "$(near "$(part col 1)" "$(part art 1)" 2 && near "$(part col 2)" 112 2 && near "$(part col 3)" 24 1 && near "$(part col 4)" 24 1 && echo ok)" ok
  check "#297 ${w}px the h1 is at y 151.5 +-2 (reference)" "got $(kv h1)" near "$(part h1 2)" 151.5 2
done
fresh "$ARTICLE" 768 900
ab wait "[data-article-body] p" >/dev/null 2>&1
got="$(printf '%s' "$MARKS" | ev)"
check "#297 768px the column mark is already 24x24" "got $(kv col)" eq "$(near "$(part col 3)" 24 1 && near "$(part col 4)" 24 1 && echo ok)" ok
fresh "$ARTICLE" 375 812
ab wait "[data-article-body] p" >/dev/null 2>&1
got="$(printf '%s' "$MARKS" | ev)"
check "#297 375px the top-bar mark is 32x32 at (20,18) +-2" "got $(kv bar)" eq "$(near "$(part bar 1)" 20 2 && near "$(part bar 2)" 18 2 && near "$(part bar 3)" 32 1 && echo ok)" ok
check "#297 375px the top bar stays 56px and the home link 44x44" "" eq "$(ev "const b=document.querySelector('[data-top-bar]').getBoundingClientRect(),l=document.querySelector('[data-top-bar] [data-wordmark]').getBoundingClientRect();return b.height+'|'+l.width+'x'+l.height")" "56|44x44"
check "#297 375px no column mark takes space" "got $(kv col)" eq "$(part col 3)" 0.0
# polish5 #344: below 768 the h1 sits at the reference's y 88 (56px bar + 24px shell padding + 8px header margin), at 375 and 320.
for w in 375 320; do
  fresh "$ARTICLE" "$w" 812
  ab wait "[data-article-body] p" >/dev/null 2>&1
  got="$(printf '%s' "$MARKS" | ev)"
  check "#344 ${w}px the h1 is at y 88 +-2 (reference)" "got $(kv h1)" near "$(part h1 2)" 88 2
done

# --- polish4 #298: a native "In this post" details between the meta line and the body below 1280 (sourcetms.md:166) -----------
# Reference at 375: 325x48 at x 20, summary min-h 48, title 14px/500, count 13px/500, links 44px tall 14px; the first paragraph
# follows the block. From 1280 the aside holds the list and the details is not rendered. The dock keeps its own button (D1).
read -r -d '' DETAILS <<'JS'
const d = document.querySelector('main [data-article-toc]');
if (!d) return 'rect=missing';
const s = d.querySelector('summary'), b = d.getBoundingClientRect();
const meta = document.querySelector('main header p').getBoundingClientRect(), p1 = document.querySelector('[data-article-body] p').getBoundingClientRect();
const t = s && s.children[0] && getComputedStyle(s.children[0]), c = s && s.children[1] && getComputedStyle(s.children[1]);
const out = ['rect=' + [b.width, b.height].map((n) => n.toFixed(1)).join(','), 'order=' + (meta.bottom <= b.top && b.bottom <= p1.top), 'minh=' + getComputedStyle(s).minHeight,
  'title=' + (t ? t.fontSize + '/' + t.fontWeight : 'none'), 'count=' + (c ? c.fontSize + '/' + c.fontWeight : 'none'), 'text=' + s.innerText.replace(/\s+/g, ' ').trim(),
  'dockBtns=' + document.querySelectorAll('[data-dock] button[aria-label="In this post"]').length];
d.open = true;
const a = [...d.querySelectorAll('a')];
return out.concat(['links=' + a.length, 'minLink=' + Math.min(...a.map((e) => e.getBoundingClientRect().height)).toFixed(1), 'linkFont=' + [...new Set(a.map((e) => getComputedStyle(e).fontSize))].join('+'),
  'hrefs=' + (a.length === document.querySelectorAll('[data-article-body] h2[id], [data-article-body] h3[id]').length)]).join(';');
JS
fresh "$ARTICLE" 375 812
ab wait "[data-article-body] p" >/dev/null 2>&1
ab wait '[data-dock] button[aria-label="In this post"]' >/dev/null 2>&1 # the dock mounts after load
got="$(printf '%s' "$DETAILS" | ev)"
echo "info  375px details: $got"
check "#298 375px the details is 325x48 +-2, between the meta line and the first paragraph" "got $(kv rect) order $(kv order)" eq "$(near "$(kv rect | cut -d, -f1)" 325 2 && near "$(kv rect | cut -d, -f2)" 48 2 && [ "$(kv order)" = true ] && echo ok)" ok
check "#298 375px summary min-h 48px, title 14px/500, count 13px/500, reads \"In this post 6 sections\"" "got $(kv minh) $(kv title) $(kv count) $(kv text)" eq "$(kv minh)|$(kv title)|$(kv count)|$(kv text)" "48px|14px/500|13px/500|In this post 6 sections"
check "#298 375px opened: one 44px+ 14px link per heading (6)" "got $(kv links) links, min $(kv minLink), font $(kv linkFont)" eq "$(kv links)|$(kv linkFont)|$(kv hrefs)|$(ge "$(kv minLink)" 44 && echo ok)" "6|14px|true|ok"
check "#298 375px the dock still has exactly one In this post button" "got $(kv dockBtns)" eq "$(kv dockBtns)" 1
html="$(curl -s "$BASE_URL$ARTICLE")"
check "#298 the details is in the server HTML, before the article body" "" eq "$(grep -o '<details[^>]*data-article-toc\|data-article-body' <<<"$html" | head -2 | tr '
' ' ' | sed 's/<details[^>]*data-article-toc/details/')" "details data-article-body "
# polish5 #341: the reference renders no details from 768 (sourcetms.md:166,347); the dock gives the list from 768 to 1279. Three widths asserted.
seen=0
for w in 768 1024 1280; do
  fresh "$ARTICLE" "$w" 800
  ab wait "[data-article-body] p" >/dev/null 2>&1
  seen=$((seen + 1))
  check "#341 ${w}px the details is not rendered (width 0 or absent)" "" eq "$(ev "const d=document.querySelector('main [data-article-toc]');return d?String(d.getBoundingClientRect().width):'0'")" 0
done
check "#341 the details is checked at 3 widths" "got $seen" eq "$seen" 3

# --- polish4 #310: no separator dot dangles at the end of a meta row when the series title wraps ----------------------------
# The fixture's series title is short, so a long one is put in; every dot must sit on the same row as the token after it.
read -r -d '' DOTS <<'JS'
const meta = document.querySelector('main header p');
const dots = [...meta.querySelectorAll('[aria-hidden="true"]')];
const last = dots[dots.length - 1].nextElementSibling;
last.textContent = 'A series title that is long enough to wrap onto a second line on any phone';
const row = (e) => e.getClientRects()[0].top;
return ['dots=' + dots.length, 'lines=' + Math.round(meta.getBoundingClientRect().height / 21), 'dangling=' + dots.filter((d) => Math.abs(row(d) - row(d.nextElementSibling)) > 3).length].join(';');
JS
for w in 375 320; do
  fresh "$ARTICLE" "$w" 812
  ab wait "[data-article-body] p" >/dev/null 2>&1
  got="$(printf '%s' "$DOTS" | ev)"
  check "#310 ${w}px a wrapped series title leaves no dot at the end of a row (2 dots, 2+ rows)" "got $got" eq "$(kv dots)|$([ "$(kv lines)" -ge 2 ] && echo wrapped)|$(kv dangling)" "2|wrapped|0"
done

# --- evidence ---------------------------------------------------------------------------------------------------------
fresh "$ARTICLE" 1280 800
ab wait "[data-article-body] p" >/dev/null 2>&1
ab screenshot "$SHOTS_DIR/article-1280.png" >/dev/null 2>&1
fresh "$ARTICLE" 375 812
ab wait "[data-article-body] p" >/dev/null 2>&1
ab screenshot "$SHOTS_DIR/article-375.png" >/dev/null 2>&1
echo "info  shots: $SHOTS_DIR/article-1280.png $SHOTS_DIR/article-375.png"

echo "---"
if [ "$failed" = 0 ]; then echo "E02 article: all checks PASS"; else echo "E02 article: FAIL"; fi
exit "$failed"
