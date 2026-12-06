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
SESSION="$(agent-browser session id --scope worktree --prefix e01-tokens)"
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

# AC-4: marker selection.
ab storage local set theme light >/dev/null 2>&1
ab reload >/dev/null 2>&1
ab wait --load load >/dev/null 2>&1
got="$(ev 'getComputedStyle(document.querySelector("h1"),"::selection").backgroundColor')"
check "AC-4 ::selection background #ffe52f" "got $got" eq "$got" "rgb(255, 229, 47)"

# AC-5: type roles. The skip link stands in for a rail link; probes use the role tokens the real components will use.
got="$(ev '(()=>{const s=getComputedStyle(document.querySelector("a"));return `${s.fontFamily.toLowerCase().includes("inter")} ${s.fontSize} ${s.lineHeight}`})()')"
check "AC-5 UI text is Inter 14px/22px" "got $got" eq "$got" "true 14px 22px"
probe='(()=>{const m=document.createElement("time");m.style.cssText="font:inherit;font-size:var(--text-meta);line-height:var(--text-meta--line-height)";m.textContent="2026-12-06";const c=document.createElement("code");c.style.cssText="font-family:var(--font-mono);font-size:var(--text-code);line-height:var(--text-code--line-height)";c.textContent="select 1";document.body.append(m,c);const a=getComputedStyle(m),b=getComputedStyle(c);const r=`${a.fontFamily.toLowerCase().includes("inter")} ${a.fontSize}/${a.lineHeight} ${b.fontFamily.toLowerCase().includes("jetbrains")} ${b.fontSize}/${b.lineHeight}`;m.remove();c.remove();return r})()'
got="$(ev "$probe")"
check "AC-5 meta Inter 12/16, code JetBrains Mono 13/22" "got $got" eq "$got" "true 12px/16px true 13px/22px"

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
