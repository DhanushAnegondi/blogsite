#!/usr/bin/env bash
# E08 footer and floor fixes (#314 footer, #315 /design meta colour, #317 source-list targets), measured on the running site
# against docs/references/sourcetms.md (footer row, measured again on sourcetms.com at 1440 and 375, both themes).
# Reference footer: no background of its own (computed rgba(0,0,0,0) in both themes), `pt 84 pb 35` from 640 up and `pt 49
# pb 28` under it, a 1px top border, three columns (identity | Pages | Elsewhere) from 768 up, 14px/21px text, copyright
# 13px/19.5px; under 768 one row: name left, "(c) 2026" right, 14px/21px. Link rows are the reference's 21px at pitch 24.5
# from 768 up, each with a 24px hit band (lead decision, polish4 round 3: WCAG 2.5.8 AA; 44px is the phone rule and the
# columns are hidden on phones).
# Needs the dev server: npm run dev -- -p 3103   Env: BASE_URL (default http://localhost:3103), SHOTS_DIR.
# No -e: every check prints PASS/FAIL. Each eval is an IIFE so top-level consts never clash between evals.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3103}"
SHOTS_DIR="${SHOTS_DIR:-results/e08/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e08-footer-$$)"
failed=0

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { { printf '(async () => {\n'; printf '%s' "$*"; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
trap 'ab close >/dev/null 2>&1 || true' EXIT
mkdir -p "$SHOTS_DIR"

fresh() { # fresh <path> <width> <height> <scheme>: a clean page at a size and colour scheme
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" "$3" >/dev/null 2>&1
  ab set media "$4" >/dev/null 2>&1
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait "main" >/dev/null 2>&1
}

# --- #314 one footer per page, after main, on four route kinds ------------------------------------------------------------
for route in / /about /design /writing/system-design-for-data-engineers; do
  fresh "$route" 1440 900 light
  got="$(ev "const f=document.querySelectorAll('footer'),m=document.querySelector('main');return f.length+'|'+(!!m&&!!f[0]&&!!(m.compareDocumentPosition(f[0])&Node.DOCUMENT_POSITION_FOLLOWING))")"
  check "#314 $route has one footer, after main" "got $got" eq "$got" "1|true"
done

# --- #314 desktop geometry at 1440 (reference: pt 84 pb 35, no own background, 1px top border, columns 216 | 264.5 | 264.5) ---
for scheme in light dark; do
  fresh / 1440 900 "$scheme"
  got="$(ev "const f=document.querySelector('footer'),s=getComputedStyle(f);return s.paddingTop+'|'+s.paddingBottom+'|'+s.backgroundColor")"
  check "#314 $scheme 1440 footer is pt 84, pb 35 with no background of its own" "got $got" eq "$got" "84px|35px|rgba(0, 0, 0, 0)"
done
fresh / 1440 900 light
got="$(ev "const q=(s)=>document.querySelector(s),f=q('footer'),id=q('footer [data-footer-identity]'),p=q('footer [data-footer-pages]'),e=q('footer [data-footer-elsewhere]');if(!id||!p||!e)return 'missing';const x=(n)=>Math.round(n.getBoundingClientRect().left);const rail=Math.round(q('[data-rail-name]').getBoundingClientRect().left);return [x(id)-rail,x(p)-x(id),x(e)-x(p),Math.round(p.getBoundingClientRect().width)].join(',')")"
check "#314 1440 identity sits on the rail name's left edge; Pages starts 251px after it, Elsewhere 292.5px after Pages (264.5px columns, 28px gap)" "got $got" eq "$got" "0,251,293,265"
got="$(ev "const t=(s)=>{const e=document.querySelector(s);if(!e)return 'none';const c=getComputedStyle(e);return c.fontSize+'/'+c.lineHeight+'/'+c.fontWeight};return [t('footer [data-footer-pages] a'),t('footer [data-footer-pages] [data-footer-label]'),t('footer [data-footer-name]'),t('footer [data-footer-copy]')].join(' ')")"
check "#314 1440 text: links and labels 14px/21px, name 14px/20.3px 500, copyright 13px/19.5px" "got $got" eq "$got" "14px/21px/400 14px/21px/400 14px/20.3px/500 13px/19.5px/400"
# Rows are whole 21px lines with a 3.5px gap (pitch 24.5 for one-line rows). At 768 the equal columns are 172px wide, so the
# longest series title wraps to two lines (the reference has shorter labels there): `one` = every row must be a single line.
ROWS="const col=(s)=>[...document.querySelectorAll(s+' a')];const cols=[col('footer [data-footer-pages]'),col('footer [data-footer-elsewhere]')];const rows=cols.flat();const lines=rows.every((a)=>{const h=a.getBoundingClientRect().height;return Math.abs(h/21-Math.round(h/21))<0.01});const gaps=cols.flatMap((c)=>c.slice(1).map((a,i)=>Math.round((a.getBoundingClientRect().top-c[i].getBoundingClientRect().bottom)*10)/10));const one=rows.every((a)=>Math.round(a.getBoundingClientRect().height*10)/10===21);let hit=0,n=0;for(const a of rows){a.scrollIntoView({block:'center'});const r=a.getBoundingClientRect(),cx=r.left+r.width/2,cy=r.top+r.height/2;for(const dy of [-11.5,-6,0,6,11.5])for(const dx of [-11.5,0,11.5]){n++;const e=document.elementFromPoint(cx+dx,cy+dy);if(e&&a.contains(e))hit++}}return rows.length+'|'+lines+'|'+(gaps.length>0&&gaps.every((g)=>g===3.5))+'|'+(hit===n)+'|'+one"
for w in 768 1023 1440; do
  fresh / "$w" 900 light
  got="$(ev "$ROWS")"
  want='true|true|true'; [ "$w" = 768 ] || want='true|true|true|true'
  check "#314 $w footer link rows are whole 21px lines 3.5px apart (21px at pitch 24.5 when one line$([ "$w" = 768 ] || echo ", all of them here")), and each link's 24px hit band answers its own taps" "got $got" test "$(echo "$got" | cut -d'|' -f2-$([ "$w" = 768 ] && echo 4 || echo 5))" = "$want" -a "${got%%|*}" -ge 3
done
# Reference (sourcetms.com, measured at 768, 1023, 1100 and 1440): the Pages and Elsewhere labels carry mb 3.5px on top of the 3.5px
# flex gap, so the first link's top is 28px under the label's top (label y127, first link y155), not 24.5px.
for w in 768 1023 1100 1440; do
  fresh / "$w" 900 light
  got="$(ev "const d=['pages','elsewhere'].map((k)=>{const c=document.querySelector('footer [data-footer-'+k+']');if(!c)return 'none';const l=c.querySelector('p'),a=c.querySelector('a');return Math.round((a.getBoundingClientRect().top-l.getBoundingClientRect().top)*10)/10});return d.join('|')")"
  check "#314 $w the first link top is 28px under the Pages and Elsewhere label top (reference: label mb 3.5px plus the 3.5px gap)" "got $got" eq "$got" "28|28"
done
fresh / 1440 900 light
got="$(ev "const rail=[...document.querySelectorAll('[data-rail] [data-nav-link]')].map((a)=>a.getAttribute('href')).join(' ');const pages=[...document.querySelectorAll('footer [data-footer-pages] a')].map((a)=>a.getAttribute('href')).join(' ');return rail===pages&&rail.length>0?'same':rail+' != '+pages")"
check "#314 1440 the Pages column is the rail's nav items, in order" "got $got" eq "$got" same
got="$(ev "const a=[...document.querySelectorAll('footer [data-footer-elsewhere] a')];const ok=['https://github.com/DhanushAnegondi/System-Design-DE','https://github.com/DhanushAnegondi/design_rules'];return a.length+'|'+a.every((x)=>ok.includes(x.href)&&x.target==='_blank'&&/noopener/.test(x.rel))")"
check "#314 1440 Elsewhere holds only links already in source.md, opened in a new tab with noopener" "got $got" test "${got#*|}" = true -a "${got%%|*}" -ge 1
got="$(ev "const f=document.querySelector('footer'),m=document.querySelector('main'),b=Math.round(f.getBoundingClientRect().height);return [...document.querySelectorAll('a[href],button,input,textarea,select,summary,[tabindex]')].filter((e)=>!e.closest('[inert]')&&e.getBoundingClientRect().width>1&&e.tabIndex>=0).pop().closest('footer')?'last-in-footer':'last-elsewhere '+b")"
check "#314 1440 the last Tab stop on the page is in the footer" "got $got" eq "$got" last-in-footer
# Gutter measured side by side with sourcetms.com (issue 314 round 1): the top rule is 843px wide at 1440 (pr 35px).
got="$(ev "const r=document.querySelector('footer [data-footer-copy-row]').parentElement.getBoundingClientRect();return Math.round(r.width)")"
check "#314 1440 the footer top rule is 843px wide (reference), not 838px" "got $got" eq "$got" 843
ab scroll down 9999 >/dev/null 2>&1
ab screenshot "$SHOTS_DIR/footer-1440-light.png" >/dev/null 2>&1

# --- #314 phone at 375 (reference: one row, no columns; pt 49 pb 28; name left, (c) 2026 right, 14px/21px) -------------------
fresh / 375 812 dark
got="$(ev "const f=document.querySelector('footer'),s=getComputedStyle(f);return s.paddingTop+'|'+s.paddingBottom+'|'+s.backgroundColor+'|'+(document.querySelector('footer [data-footer-pages]').offsetParent===null?'hidden':'shown')+'|'+(document.documentElement.scrollWidth<=innerWidth)")"
check "#314 375 footer is pt 49, pb 28, no background, columns hidden, no sideways scroll" "got $got" eq "$got" "49px|28px|rgba(0, 0, 0, 0)|hidden|true"
got="$(ev "const e=document.querySelector('footer [data-footer-copy-row]');if(!e)return 'missing';const k=[...e.children].filter((c)=>getComputedStyle(c).display!=='none'),r=k.map((c)=>c.getBoundingClientRect()),s=getComputedStyle(k[0]);return k.length+'|'+s.fontSize+'/'+s.lineHeight+'|'+(r[0].left<r[1].left)+'|'+k.map((c)=>c.textContent.trim()).join('~')")"
check "#314 375 one row, name left and (c) 2026 right, 14px/21px" "got $got" eq "$got" "2|14px/21px|true|Dhanush Anegondi~© 2026"
got="$(ev "const s=getComputedStyle(document.querySelector('footer > div'));return s.paddingLeft+'|'+s.paddingRight")"
check "#314 375 the footer inner box has padding 17.5px each side (reference text starts at x=17.5)" "got $got" eq "$got" "17.5px|17.5px"
ab scroll down 9999 >/dev/null 2>&1
ab screenshot "$SHOTS_DIR/footer-375-dark.png" >/dev/null 2>&1

# --- #315 /design meta uses the article meta colour (gray-11) in both themes --------------------------------------------------
for scheme in light dark; do
  fresh /design 1440 900 "$scheme"
  got="$(ev "const p=document.createElement('span');p.className='text-gray-11';document.body.append(p);const want=getComputedStyle(p).color;p.remove();const t=document.querySelector('main time');return getComputedStyle(t).color===want?'gray-11':'got '+getComputedStyle(t).color+' want '+want")"
  check "#315 $scheme /design date and read time use gray-11" "got $got" eq "$got" gray-11
done

# --- #317 / #337 / #351 / #347 source links (lead ruling L3, polish5) -------------------------------------------------------------
# Under 768 each source row is a 44px hit row and the link fills it, so boxes cannot overlap. From 768 the link's pad stops at the
# midpoint of the 8.75px row gap: the hit box is the reference pitch, 29.35px (above the WCAG 2.5.8 24px floor, like the nav and
# index rows, ruling 184 and L2), and the rows keep the reference 20.6px. A link carries no min-width of its own (issue 337).
SRC_ART='section[aria-label=Sources] li a'
SRC_DES='main ul li a'
HIT="const ls=[...document.querySelectorAll('SEL')];let n=0,bad=0;for(const a of ls){a.scrollIntoView({block:'center'});await new Promise((r)=>setTimeout(r,150));const r=a.getBoundingClientRect();for(let y=r.top+0.5;y<r.bottom;y+=3){n++;const e=document.elementFromPoint(r.left+10,y);if(!e||!a.contains(e))bad++}}return ls.length+'|'+n+'|'+bad"
for w in 375 1440; do
  if [ "$w" = 375 ]; then lo=43.5; hi=1000; else lo=29.3; hi=29.4; fi
  fresh /writing/system-design-for-data-engineers "$w" 900 light
  got="$(ev "const a=[...document.querySelectorAll('$SRC_ART')].map((e)=>e.getBoundingClientRect().height);return a.length+'|'+a.every((h)=>h>=$lo&&h<=$hi)+'|'+a.join(',')")"
  check "#351 $w article source link box is $lo to $hi px tall (44px rows under 768, the 29.35px row pitch from it)" "got $got" test "$(echo "$got" | cut -d'|' -f2)" = true -a "${got%%|*}" -ge 1
  got="$(ev "const a=document.querySelector('$SRC_ART');const li=a.closest('li');return getComputedStyle(a).minWidth+'|'+getComputedStyle(li).alignItems")"
  check "#337 $w a source link has no min-width of its own and its row aligns centre" "got $got" eq "$got" "auto|center"
  got="$(ev "${HIT/SEL/$SRC_ART}")"
  check "#351 $w every 3px of each article source row, underline included, hits its own link" "got $got" test "${got##*|}" = 0 -a "$(echo "$got" | cut -d'|' -f2)" -ge 6 -a "${got%%|*}" -ge 1
  [ "$w" = 1440 ] && { got="$(ev "const l=[...document.querySelectorAll('section[aria-label=Sources] li')].map((e)=>Math.round(e.getBoundingClientRect().height*10)/10);return l.length+'|'+l.every((h)=>h<=21)")"
  check "#317 $w article source rows stay 20.6px (reference), the hit box is the link's padding" "got $got" test "${got#*|}" = true -a "${got%%|*}" -ge 1; }
  fresh /design "$w" 900 light
  got="$(ev "const a=[...document.querySelectorAll('$SRC_DES')].map((e)=>e.getBoundingClientRect().height);return a.length+'|'+a.every((h)=>h>=$lo&&h<=$hi)+'|'+a.join(',')")"
  check "#351 $w /design source link box is $lo to $hi px tall" "got $got" test "$(echo "$got" | cut -d'|' -f2)" = true -a "${got%%|*}" -ge 2
  [ "$w" = 375 ] && { got="$(ev "const a=[...document.querySelectorAll('$SRC_DES')].map((e)=>e.getBoundingClientRect().width);return a.length+'|'+a.every((x)=>x>=43.5)+'|'+a.join(',')")"
  check "#351 375 /design source links are at least 44px wide (a short title such as Inter keeps its own min width; article repo names never need it)" "got $got" test "$(echo "$got" | cut -d'|' -f2)" = true -a "${got%%|*}" -ge 2; }
  got="$(ev "${HIT/SEL/$SRC_DES}")"
  check "#351 $w every 3px of each /design source row, underline included, hits its own link" "got $got" test "${got##*|}" = 0 -a "$(echo "$got" | cut -d'|' -f2)" -ge 12 -a "${got%%|*}" -ge 2
done
fresh /design 1440 900 light
got="$(ev "const l=[...document.querySelectorAll('main ul li')].map((e)=>Math.round(e.getBoundingClientRect().height*10)/10);const y=[...document.querySelectorAll('main ul li')].map((e)=>e.getBoundingClientRect().top);const pitch=y.slice(1).map((v,i)=>Math.round((v-y[i])*10)/10);return l.length+'|'+l.every((h)=>h<=21)+'|'+pitch.every((p)=>p>=29.3&&p<=29.5)+'|'+l.join(',')+'|'+pitch.join(',')")"
check "#317 1440 /design Sources rows are 20.6px with pitch 29.4px (reference)" "got $got" test "$(echo "$got" | cut -d'|' -f2,3)" = 'true|true' -a "${got%%|*}" -ge 2

# --- #314 round 3: breakpoints measured on sourcetms.com (640, 700, 767: pt 84, pb 28, 28px gutter; 768 up: pb 35, columns) ---
for w in 640 700 767; do
  fresh / "$w" 900 light
  got="$(ev "const f=document.querySelector('footer'),s=getComputedStyle(f);const r=document.querySelector('footer [data-footer-copy-row]').parentElement.getBoundingClientRect();return s.paddingTop+'|'+s.paddingBottom+'|'+(document.querySelector('footer [data-footer-pages]').offsetParent===null?'hidden':'shown')+'|'+r.left+'|'+(Math.round(r.width)===innerWidth-66)")"
  check "#314 $w footer is pt 84, pb 28, columns hidden, a 28px gutter (rule at x 28, innerWidth minus 66 wide, as the reference)" "got $got" eq "$got" "84px|28px|hidden|28|true"
done
# Elsewhere label x measured on the reference: 768 -> 467.5, 1023 -> 616.4, 1100 -> 666.5 (two equal columns filling the area)
for pair in 768:467.5 1023:616.4 1100:666.5 1440:711.5; do
  w="${pair%%:*}"; want="${pair##*:}"
  fresh / "$w" 900 light
  got="$(ev "const s=getComputedStyle(document.querySelector('footer'));const p=document.querySelector('footer [data-footer-pages]'),e=document.querySelector('footer [data-footer-elsewhere]');const pr=p.getBoundingClientRect(),er=e.getBoundingClientRect();return s.paddingTop+'|'+s.paddingBottom+'|'+(pr.right<=er.left&&er.right<=innerWidth)+'|'+(document.documentElement.scrollWidth<=innerWidth)+'|'+Math.round(er.left*10)/10")"
  check "#314 $w footer is pt 84, pb 35, columns inside the viewport, Elsewhere at x $want (reference)" "got $got" eq "$got" "84px|35px|true|true|$want"
done

# --- #314 round 3 / #336: the article dock (fixed, 16px above the window bottom, hidden from 1280) must not cover the footer's last row --
# Footer pb on dock pages below 1280 = dock height + its 16px offset + the reference 28px; from 1280 and on pages without a dock it is the reference's.
for w in 375 768 1023 1279; do
  fresh /writing/system-design-for-data-engineers "$w" 812 light
  got="$(ev "for(let i=0;i<60;i++){scrollTo(0,document.documentElement.scrollHeight);await new Promise((r)=>setTimeout(r,100));if(Math.ceil(scrollY+innerHeight)>=document.documentElement.scrollHeight)break}const c=document.querySelector('footer [data-footer-copy-row]').getBoundingClientRect(),d=document.querySelector('[data-dock]').getBoundingClientRect(),pb=parseFloat(getComputedStyle(document.querySelector('footer')).paddingBottom);return Math.round(c.bottom)+'|'+Math.round(d.top)+'|'+(c.bottom<=d.top)+'|'+(Math.round(pb)===Math.round(d.height)+16+28)+'|'+pb")"
  check "#336 $w article scrolled to the end: the copyright row ends above the dock and the footer pb is dock height + 16 + 28" "got $got" test "$(echo "$got" | cut -d'|' -f3,4)" = 'true|true'
  [ "$w" = 375 ] && ab screenshot "$SHOTS_DIR/footer-375-article-dock.png" >/dev/null 2>&1
done
for pair in 1280:35 1440:35; do
  w="${pair%%:*}"
  fresh /writing/system-design-for-data-engineers "$w" 900 light
  got="$(ev "const f=getComputedStyle(document.querySelector('footer')).paddingBottom,d=document.querySelector('[data-dock]');return f+'|'+(!d||d.offsetParent===null)")"
  check "#336 $w article (dock hidden from 1280): footer pb stays the reference ${pair##*:}px" "got $got" eq "$got" "${pair##*:}px|true"
done
for pair in 375:28 1279:35; do
  w="${pair%%:*}"
  fresh /about "$w" 812 light
  got="$(ev "return getComputedStyle(document.querySelector('footer')).paddingBottom+'|'+(document.querySelector('[data-dock]')===null)")"
  check "#336 $w /about has no dock: footer pb stays the reference ${pair##*:}px" "got $got" eq "$got" "${pair##*:}px|true"
done

[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
