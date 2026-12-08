#!/usr/bin/env bash
# E01 /about and the render-error fallback (#23): AC-1 snapshot of /about, AC-2 forced throw shows the calm line with
# Reload and index links, UX laws (no animation on the prose, 44px targets), phone width, screenshots.
# Needs a running dev server: npm run dev -- -p 3103   (error page: /lab/error, dev only)
# Env: BASE_URL (default http://localhost:3103), SHOTS_DIR (default results/e01/shots).
# No -e: every check prints PASS/FAIL.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3103}"
SHOTS_DIR="${SHOTS_DIR:-results/e01/shots}"
SESSION="$(agent-browser session id --scope worktree --prefix e01-about-$$)"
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

open_page() { # the first navigation after a compile can abort; retry
  ab open "$BASE_URL$1" >/dev/null 2>&1 || ab open "$BASE_URL$1" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
}
fresh() { # fresh <path> <width> <height>
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" "$3" >/dev/null 2>&1
  open_page "$1"
}

# --- AC-1: /about -----------------------------------------------------------------------------------------------
fresh /about 1280 800
ab wait "[data-about]" >/dev/null 2>&1 # cold server: the first compile outlasts `wait --load`
check "AC-1 /about renders (article present)" "" eq "$(ev "return document.querySelectorAll('[data-about]').length")" 1
check "AC-1 one h1, text About" "" eq "$(ev "const h=document.querySelectorAll('h1');return h.length+'/'+h[0]?.textContent")" "1/About"
got="$(ev "const a=document.querySelector('[data-about]'),m=document.querySelector('main'),p=a.querySelector('p');return (Math.abs(a.getBoundingClientRect().width-m.getBoundingClientRect().width)<1)+'|'+(p.getBoundingClientRect().width<=parseFloat(getComputedStyle(p).maxWidth)+0.5)+'|'+getComputedStyle(p).maxWidth.endsWith('px')")"
check "issue 177 AC-1 the article fills the text column and paragraphs stop at 65ch" "got $got" eq "$got" "true|true|true"
got="$(ev "const t=document.querySelector('[data-about]').innerText;return t.includes('Dhanush Anegondi')&&t.includes('112 topics in 9 tracks')?'body':'missing'")"
check "AC-1 body comes from about.mdx" "got $got" eq "$got" body
got="$(ev "const p=document.querySelector('[data-about] p');return getComputedStyle(p,'::first-letter').float+'/'+document.querySelectorAll('[data-end-card],[data-drop-cap]').length")"
check "AC-1 no drop cap, no end card" "got $got" eq "$got" "none/0"
got="$(ev "const a=document.querySelector('[data-about]');return [...a.querySelectorAll('h1,h2,p')].map(e=>getComputedStyle(e).fontWeight).filter((w,i,l)=>l.indexOf(w)===i).sort().join(',')")"
check "issue 177 type: 400 body, 500 title, 600 section headings only" "got $got" eq "$got" "400,500,600"
got="$(ev "return getComputedStyle(document.querySelector('[data-about] p')).fontFamily.split(',')[0]")"
check "body is Inter" "got $got" eq "$got" Inter
check "Cognitive load: no animation on the prose" "" eq "$(ev "return document.getAnimations().filter(a=>a.effect&&a.effect.target&&a.effect.target.closest&&a.effect.target.closest('[data-about]')).length")" 0
check "link goes to the public repo, opens safely" "" eq "$(ev "const a=document.querySelector('[data-about] a');return a.href+'/'+a.rel")" "https://github.com/DhanushAnegondi/System-Design-DE/noopener noreferrer"
check "no horizontal scroll at 1280" "" eq "$(ev "return document.documentElement.scrollWidth<=window.innerWidth")" true
ab screenshot "$SHOTS_DIR/about-1280.png" >/dev/null 2>&1
ab set viewport 375 812 >/dev/null 2>&1
open_page /about
check "phone: no horizontal scroll" "" eq "$(ev "return document.documentElement.scrollWidth<=window.innerWidth")" true
ab screenshot "$SHOTS_DIR/about-375.png" >/dev/null 2>&1

# --- AC-2: a forced throw ---------------------------------------------------------------------------------------
fresh /lab/error 1280 800
ab wait "[data-render-error]" >/dev/null 2>&1
check "AC-2 the render error line shows" "" eq "$(ev "return document.querySelector('[data-render-error]')?.innerText.split('\n')[0]")" "This page broke while loading."
check "AC-2 a Reload button and an index link" "" eq "$(ev "const r=document.querySelector('[data-error-reload]'),i=document.querySelector('[data-error-index]');return r.tagName+'/'+r.textContent+'/'+i.tagName+'/'+i.textContent+'/'+i.getAttribute('href')")" "BUTTON/Reload/A/Go to the index//"
got="$(ev "return [...document.querySelectorAll('[data-error-reload],[data-error-index]')].map(e=>{const r=e.getBoundingClientRect();return Math.round(r.height)}).join(',')")"
check "Fitts: both controls are 44px tall" "got $got" eq "$got" "44,44"
got="$(ev "const t=document.querySelector('main').innerText;return /\bat \w|Error:|forced render error|\.tsx|\.ts:/.test(t)?'leaks':'clean'")"
check "no stack trace or message in the content area" "got $got" eq "$got" clean
check "Peak-end: no sticker or image on the error" "" eq "$(ev "return document.querySelectorAll('main img, main svg').length")" 0
ab screenshot "$SHOTS_DIR/render-error-1280.png" >/dev/null 2>&1
ab click "[data-error-index]" >/dev/null 2>&1
ab wait --fn "location.pathname=='/'" >/dev/null 2>&1 # a cold server compiles / first, which takes longer than any fixed sleep (#146)
ab wait --load load >/dev/null 2>&1
check "AC-2 the index link goes home" "" eq "$(ev "return location.pathname")" /
fresh /lab/error 1280 800
ab wait "[data-render-error]" >/dev/null 2>&1
ev "window.__marker=1;return 'ok'" >/dev/null
ab click "[data-error-reload]" >/dev/null 2>&1
ab wait --fn "!window.__marker && !!document.querySelector('[data-render-error]')" >/dev/null 2>&1 # reloaded: marker gone, error back
ab wait --load load >/dev/null 2>&1
check "AC-2 Reload reloads the page (state reset, error shows again)" "" eq "$(ev "return (window.__marker||0)+'/'+(document.querySelector('[data-render-error]')?'error':'none')")" "0/error"
# The error shell is served without the root layout's head script (#145): the stored theme must still hold on a hard load.
fresh /about 1280 800
ab set media dark >/dev/null 2>&1
ev "localStorage.setItem('theme','light');return 'ok'" >/dev/null
open_page /lab/error
ab wait "[data-render-error]" >/dev/null 2>&1
check "stored light on a dark OS: the error page has data-theme light" "" eq "$(ev "return document.documentElement.dataset.theme")" light
got="$(ev "return getComputedStyle(document.body).backgroundColor")"
check "stored light on a dark OS: the error page background is light" "got $got" eq "$got" "rgb(252, 252, 252)"
ab screenshot "$SHOTS_DIR/render-error-light-on-dark-os.png" >/dev/null 2>&1
ev "localStorage.clear();return 'ok'" >/dev/null
ab set media light >/dev/null 2>&1

ab set viewport 375 812 >/dev/null 2>&1
open_page /lab/error
ab wait "[data-render-error]" >/dev/null 2>&1
check "phone: error line fits, no horizontal scroll" "" eq "$(ev "return document.documentElement.scrollWidth<=window.innerWidth")" true
ab screenshot "$SHOTS_DIR/render-error-375.png" >/dev/null 2>&1

[ "$failed" -eq 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit "$failed"
