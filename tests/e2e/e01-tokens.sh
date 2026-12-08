#!/usr/bin/env bash
# E01 design tokens flow (#16): theme before first paint, marker selection, type roles, reduced motion, focus ring.
# Needs a running dev server: npm run dev -- -p 3101
# Env: BASE_URL (default http://localhost:3101), SHOTS_DIR (default results/e01/shots).
# No -e: every check prints PASS/FAIL; a failed capture becomes a non-empty failure text.
# Each eval is an IIFE: a top-level const would clash with the next eval in the same page.
# Note: Next minifies CSS, so --dur-* read back as 0s / .15s, not 0ms / 150ms; the checks compare numbers in ms.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
SHOTS_DIR="${SHOTS_DIR:-results/e01/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e01-tokens-$$)"
failed=0

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { ab eval "$1" 2>/dev/null | tr -d '"' | tr -d '\r'; } # eval one expression, print its string result
eq() { [ "$1" = "$2" ]; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

open_page() { # the first navigation after a compile can abort; retry once
  ab open "$BASE_URL/" >/dev/null 2>&1 || ab open "$BASE_URL/" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
}

ROOT='getComputedStyle(document.documentElement)'
BG="$ROOT.backgroundColor"

ab open about:blank >/dev/null 2>&1
ab set viewport 1280 800 >/dev/null 2>&1
open_page || { echo "FAIL open $BASE_URL/: navigation failed"; exit 1; }
ab storage local clear >/dev/null 2>&1

# AC-2: dark OS, empty storage -> dark ground on first load.
ab set media dark >/dev/null 2>&1
open_page
got="$(ev "$BG")"
check "AC-2 dark OS + empty storage paints #111111" "got $got" eq "$got" "rgb(17, 17, 17)"
got="$(ev 'document.documentElement.dataset.theme')"
check "AC-2 data-theme=dark" "got $got" eq "$got" dark

# AC-2 first paint: the theme script sits in <head> ahead of the stylesheet-free body, as inline HTML (no JS needed to fetch it).
html="$(curl -s "$BASE_URL/")"
head_part="${html%%</head>*}"
check "theme script is inline in <head>" "" grep -q 'localStorage.getItem' <<<"$head_part"

# AC-3: stored light wins over a dark OS and survives reload.
ab storage local set theme light >/dev/null 2>&1
ab reload >/dev/null 2>&1
ab wait --load load >/dev/null 2>&1
got="$(ev "$BG")"
check "AC-3 stored light paints #fcfcfc" "got $got" eq "$got" "rgb(252, 252, 252)"
got="$(ev 'document.documentElement.dataset.theme')"
check "AC-3 data-theme=light after reload" "got $got" eq "$got" light

# UX law: no theme flash, CLS 0 on a reload that changes theme against the OS.
cls="$(ab vitals 2>/dev/null | sed -n 's/.*cls: \([0-9.]*\).*/\1/p' | head -1)"
check "CLS 0 on themed reload" "got '$cls'" eq "$cls" 0

# UX law: contrast >= 4.5 for text and secondary text on the ground, both themes.
contrast_js='(()=>{const p=(c)=>c.match(/[\d.]+/g).slice(0,3).map(Number);const L=(c)=>{const[r,g,b]=p(c).map(v=>{v/=255;return v<=.03928?v/12.92:((v+.055)/1.055)**2.4});return .2126*r+.7152*g+.0722*b};const r=(a,b)=>{const x=L(a),y=L(b);return(Math.max(x,y)+.05)/(Math.min(x,y)+.05)};const s=getComputedStyle(document.documentElement);const v=(n)=>{const e=document.createElement("i");e.style.color=`var(${n})`;document.body.append(e);const c=getComputedStyle(e).color;e.remove();return c};const bg=s.backgroundColor;return Math.min(r(v("--text"),bg),r(v("--text-secondary"),bg)).toFixed(2)})()'
for theme in light dark; do
  ab storage local set theme "$theme" >/dev/null 2>&1
  ab reload >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  got="$(ev "$contrast_js")"
  check "contrast >= 4.5 ($theme)" "got $got" awk -v c="${got:-0}" 'BEGIN{exit !(c>=4.5)}'
done

# Issue 340: below 768 the muted text steps one lightness step darker in light (sourcetms.md 3, gray-11 at 375 is
# oklch 0.415 against 0.465 from 768); dark keeps one value (measured 2026-12-08). 768 sits on the desktop side.
muted_js='(()=>{const e=document.createElement("i");e.style.color="var(--text-secondary)";document.body.append(e);const c=getComputedStyle(e).color.match(/[0-9]+/g)[0];e.remove();return c})()'
for theme in light dark; do
  ab storage local set theme "$theme" >/dev/null 2>&1
  ab reload >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  vals=""
  for w in 375 767 768 1440; do
    ab set viewport "$w" 800 >/dev/null 2>&1
    vals="$vals $(ev "$muted_js")"
  done
  set -- $vals
  if [ "$theme" = light ]; then
    check "issue 340 light --text-secondary: darker at 375 and 767 than at 768 and 1440" "red at 375/767/768/1440: $vals" awk -v a="$1" -v b="$2" -v c="$3" -v d="$4" 'BEGIN{exit !(a>0 && a<d && b==a && c==d)}'
  else
    check "issue 340 dark --text-secondary: one value at 375, 767, 768 and 1440" "red at 375/767/768/1440: $vals" awk -v a="$1" -v b="$2" -v c="$3" -v d="$4" 'BEGIN{exit !(a>0 && a==b && a==c && a==d)}'
  fi
done
ab set viewport 1280 800 >/dev/null 2>&1

# AC-4: marker selection.
ab storage local set theme light >/dev/null 2>&1
ab reload >/dev/null 2>&1
ab wait --load load >/dev/null 2>&1
got="$(ev 'getComputedStyle(document.querySelector("h1"),"::selection").backgroundColor')"
check "AC-4 ::selection background #ffe52f" "got $got" eq "$got" "rgb(255, 229, 47)"

# AC-5: type roles (#177: sourcetms.md, Inter only, 14px root, 14/21 UI, 13/19.5 meta, code 0.875em of its parent).
got="$(ev '(()=>{const s=getComputedStyle(document.querySelector("a"));return `${s.fontFamily.toLowerCase().includes("inter")} ${s.fontSize} ${s.lineHeight}`})()')"
check "AC-5 UI text is Inter 14px/21px" "got $got" eq "$got" "true 14px 21px"
got="$(ev '(()=>{const h=getComputedStyle(document.documentElement),b=getComputedStyle(document.body);return [h.fontSize,b.letterSpacing,b.webkitFontSmoothing||"n/a"].join(" ")})()')"
check "#177 root 14px, body tracking -0.006em (-0.084px), antialiased" "got $got" eq "$got" "14px -0.084px antialiased"
probe='(()=>{const m=document.createElement("time");m.style.cssText="font:inherit;font-size:var(--text-meta);line-height:var(--text-meta--line-height)";m.textContent="2026-12-06";const c=document.createElement("code");c.style.cssText="font-family:var(--font-mono);font-size:var(--text-code)";c.textContent="select 1";document.body.append(m,c);const a=getComputedStyle(m),b=getComputedStyle(c);const r=`${a.fontFamily.toLowerCase().includes("inter")} ${a.fontSize}/${a.lineHeight} ${b.fontFamily.toLowerCase().includes("jetbrains")} ${b.fontSize}`;m.remove();c.remove();return r})()'
got="$(ev "$probe")"
check "AC-5 meta Inter 13/19.5, code JetBrains Mono at 0.875em (12.25px in 14px text)" "got $got" eq "$got" "true 13px/19.5px true 12.25px"
got="$(ev '(()=>{const css=[...document.styleSheets].map(s=>{try{return [...s.cssRules].map(r=>r.cssText).join("")}catch{return ""}}).join("");return [/pirata/i.test(css),[...document.fonts].some(f=>/pirata/i.test(f.family))].join(",")})()')"
check "#177 no Pirata One @font-face and no Pirata face in document.fonts" "got $got" eq "$got" "false,false"

# #177 AC-1: the measured elements at 1280 (sourcetms.md 5 and 10.3). Index rows need fixture content (CONTENT_DIR).
el() { # el <selector> -> "family size/line weight"
  ev "(()=>{const e=document.querySelector('$1');if(!e)return 'missing';const s=getComputedStyle(e);return [s.fontFamily.split(',')[0].replace(/[\"']/g,'').split(' ')[0],s.fontSize+'/'+s.lineHeight,s.fontWeight].join(' ')})()"
}
got="$(el '[data-rail] [data-rail-name]')"; check "#177 rail name Inter 14px/20.3px 500" "got $got" eq "$got" "Inter 14px/20.3px 500"
got="$(el '[data-rail] [data-rail-line]')"; check "#177 rail muted line Inter 14px/20.3px 400" "got $got" eq "$got" "Inter 14px/20.3px 400"
got="$(ev "(()=>{const i=document.querySelector('[data-rail] [data-wordmark] img, [data-rail] [data-wordmark] [data-mark]');if(!i)return 'missing';const r=i.getBoundingClientRect();return r.width+'x'+r.height})()")"
check "#177 rail mark is 32x32" "got $got" eq "$got" "32x32"
got="$(el '[data-rail] [data-nav-link]')"; check "#177 rail nav Inter 14px/21px 400" "got $got" eq "$got" "Inter 14px/21px 400"
got="$(el 'main h1')"; check "#177 index h1 Inter 14px/22.4px 500" "got $got" eq "$got" "Inter 14px/22.4px 500"
if [ "$(ev "!!document.querySelector('[data-index-row]')")" = true ]; then
  got="$(el '[data-index-row] [data-index-title]')"; check "#177 index row title Inter 14px/21px 400" "got $got" eq "$got" "Inter 14px/21px 400"
  got="$(el '[data-index-row] time')"; check "#177 index row date Inter 14px/21px 400" "got $got" eq "$got" "Inter 14px/21px 400"
  got="$(el '[data-index-row] [data-index-year]')"; check "#177 index year Inter 14px/21px 400" "got $got" eq "$got" "Inter 14px/21px 400"
  got="$(ev "(()=>{const r=document.querySelector('[data-index-row]'),g=r.querySelector('[data-index-glyph]').getBoundingClientRect(),y=r.querySelector('[data-index-year]').getBoundingClientRect(),c=getComputedStyle(r);return [Math.round(g.width)+'x'+Math.round(g.height),Math.round(y.width),c.paddingLeft,c.borderTopLeftRadius].join(' ')})()")"
  check "#177 row: 14px glyph, 64px year column, 10.5px side padding, 6px radius" "got $got" eq "$got" "14x14 64 10.5px 6px"
else
  echo "SKIP row checks (no rows: start the server with CONTENT_DIR=tests/fixtures/index-content)"
fi
ab set viewport 375 812 >/dev/null 2>&1
open_page
if [ "$(ev "!!document.querySelector('[data-index-row]')")" = true ]; then
  got="$(el '[data-index-row] [data-index-title]')"; check "#177 phone row title Inter 16px/24px 400" "got $got" eq "$got" "Inter 16px/24px 400"
fi
got="$(ev "(()=>{const m=document.querySelector('[data-top-bar] [data-wordmark]'),i=m.querySelector('img,[data-mark]').getBoundingClientRect(),r=m.getBoundingClientRect();return [Math.round(i.width)+'x'+Math.round(i.height),r.width>=44&&r.height>=44,m.textContent.trim()===''].join(' ')})()")"
check "#177 phone top bar: the 32px mark only, in a 44px link, no text" "got $got" eq "$got" "32x32 true true"
ab set viewport 1280 800 >/dev/null 2>&1
open_page

# AC-7: keyboard focus ring.
ab press Tab >/dev/null 2>&1
got="$(ev '(()=>{const e=document.activeElement,s=getComputedStyle(e);return `${e.tagName} ${s.outlineStyle} ${s.outlineWidth} ${s.outlineOffset} ${s.outlineColor}`})()')"
check "AC-7 Tab focus ring 2px solid gray-12, offset 2px" "got $got" eq "$got" "A solid 2px 2px rgb(32, 32, 32)"
mkdir -p "$SHOTS_DIR"
shot="$SHOTS_DIR/i16-tokens-light-1280.png"
rm -f "$shot"
ab screenshot "$shot" >/dev/null 2>&1
check "screenshot $shot" "file missing or empty" [ -s "$shot" ]

# AC-6: reduced motion zeroes the three duration vars (compared as ms: Next minifies 0ms to 0s).
ab set media light reduced-motion >/dev/null 2>&1
ab reload >/dev/null 2>&1
ab wait --load load >/dev/null 2>&1
ms_js='["colour","plate","reflow"].map(n=>{const v=getComputedStyle(document.documentElement).getPropertyValue("--dur-"+n).trim();return v.endsWith("ms")?parseFloat(v):parseFloat(v)*1000}).join(",")'
got="$(ev "$ms_js")"
check "AC-6 reduced motion: --dur-* are 0" "got $got" eq "$got" "0,0,0"
ab set media light >/dev/null 2>&1
ab reload >/dev/null 2>&1
ab wait --load load >/dev/null 2>&1
got="$(ev "$ms_js")"
check "AC-1 --dur-* are 150,180,400 without reduced motion" "got $got" eq "$got" "150,180,400"

ab storage local clear >/dev/null 2>&1
exit "$failed"
