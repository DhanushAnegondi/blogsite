#!/usr/bin/env bash
# E08 UJ-5 (#101) AC-3: recover from a bad URL. A reader opens /writing/atlas (a mistyped link): the page is a friendly
# dead end that shows the path, no image trail, and Ctrl+K "atlas" Enter opens the atlas article in two keystrokes.
# Steps per mode (mouse 1440, keyboard 1440, touch iPhone 14 at 375, reduced motion 1440):
#   (1) status 404 (curl, once); the card is svg[role=img] with [data-qsl] parts whose aria-label names NO SIGNAL / Ch 404;
#       the path line is filled once hydration has run,
#   (2) the line starts "Nothing at /writing/atlas.",
#   (3) mouse and reduced motion: 10 pointer steps across the card add no img[src*="/stickers/"] outside it and mount
#       no trail (the trail lives on /design only); touch has no pointer,
#   (4) Ctrl+K (touch: the top-bar search button), QUERY, Enter (mouse: click the first option, touch: tap it) opens
#       /writing/data-modeling-atlas with its h1.
# Keyboard also checks the failure path: first Tab is the skip link, Enter moves focus to main, the next Tab stops on the
# first "Elsewhere" link, href="/".
# Needs a production server: npm run build && npx next start -p 3103
#   BASE_URL=http://localhost:3103 bash tests/e2e/uj-5.sh
# Env: BASE_URL (default http://localhost:3103), SHOTS_DIR (default results/e08/shots; an absolute one is a drive path,
# D:/..., because ab() turns off Git Bash path conversion), QUERY (default atlas; the mutation uses atlsa and zzzz).
# No -e: every check prints PASS/FAIL; exit 1 when one fails. Every wait is on a condition with a limit, never a fixed delay.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3103}"
SHOTS_DIR="${SHOTS_DIR:-results/e08/shots}"
QUERY="${QUERY:-atlas}"
BAD=/writing/atlas
HREF=/writing/data-modeling-atlas
TITLE="$(sed -n 's/^title: //p' content/writing/data-modeling-atlas.mdx | head -1 | tr -d '\r')"
SESSION="$(agent-browser session id --scope worktree --prefix uj-5-$$)"
failed=0
[ -n "$TITLE" ] || { echo "FAIL the atlas article has no title in content/writing/data-modeling-atlas.mdx (run from the repo root)"; exit 1; }
mkdir -p "$SHOTS_DIR"

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
# Git Bash rewrites a lone "/" into a Windows path; keys and selectors go through untouched.
ab() { MSYS2_ARG_CONV_EXCL='*' agent-browser --session "$SESSION" "$@"; }
ev() { { printf '(async () => {\n'; if [ $# -gt 0 ]; then printf '%s' "$*"; else cat; fi; printf '\n})()'; } | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

if [ "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL/")" != 200 ]; then echo "FAIL preflight: $BASE_URL/ is not 200. Start 'npx next start -p 3103' after a build (header of this file)."; exit 1; fi
check "step 1 $BAD answers HTTP 404 (curl, once)" "" eq "$(curl -s -o /dev/null -w '%{http_code}' "$BASE_URL$BAD")" 404

OPT="document.querySelector('[data-results] [role=listbox] [role=option]')"
until_open() { ev "for(let i=0;i<400;i++){const d=document.querySelector('[data-palette-dialog]'),p=document.querySelector('[data-palette-panel]');if(d?.open&&p&&p.getAnimations().length===0)return 'open';await new Promise(r=>setTimeout(r,50))}return 'timeout'"; }
# The query, then the first option's title once it is the atlas article (or what is there at the 8s limit).
first_hit() {
  ab fill "[data-palette-input]" "$QUERY" >/dev/null 2>&1
  ev "let t='none';for(let i=0;i<160;i++){t=$OPT?.querySelector('[data-result-title]')?.textContent??'none';if(t===\`$TITLE\`)break;await new Promise(r=>setTimeout(r,50))}return t"
}
# path|h1 once the article has landed (or what is there at the limit); 2 polls for a cold route.
landed() {
  local got i
  for i in 1 2; do
    got="$(ev "for(let i=0;i<200;i++){if(location.pathname==='$HREF'&&document.querySelector('main h1')?.textContent===\`$TITLE\`)break;await new Promise(r=>setTimeout(r,50))}return location.pathname+'|'+(document.querySelector('main h1')?.textContent??'none')")"
    [ "$got" = "$HREF|$TITLE" ] && break
  done
  printf '%s' "$got"
}

run_mode() { # run_mode <mode> <width> <height>
  local mode="$1" w="$2" h="$3" got label card
  ab close >/dev/null 2>&1; ab open about:blank >/dev/null 2>&1
  ab set viewport "$w" "$h" >/dev/null 2>&1
  if [ "$mode" = touch ]; then ab set device "iPhone 14" >/dev/null 2>&1; fi
  if [ "$mode" = reduced-motion ]; then ab set media light reduced-motion >/dev/null 2>&1; else ab set media light >/dev/null 2>&1; fi
  # the first navigation after a device switch can abort (ERR_ABORTED) with exit 0: open again until the page is there
  for got in 1 2 3; do
    ab open "$BASE_URL$BAD" >/dev/null 2>&1
    ab wait --load load >/dev/null 2>&1
    [ "$(ev "return location.pathname")" = "$BAD" ] && break
  done
  # the line is empty ("Nothing here.") until hydration fills the path (app/not-found-card.tsx)
  ev "for(let i=0;i<200;i++){if(document.querySelector('[data-not-found-line]')?.textContent.includes('$BAD'))break;await new Promise(r=>setTimeout(r,50))}return 1" >/dev/null

  # (1) the no-signal card
  got="$(ev "const s=document.querySelector('main figure svg[role=img]');return [(s?.getAttribute('aria-label')??'').includes('Call sign NO SIGNAL'),(s?.getAttribute('aria-label')??'').includes('Ch 404'),s?s.querySelectorAll('[data-qsl]').length:0].join('|')")"
  check "$mode step 1 the card (svg[role=img]) names NO SIGNAL and Ch 404 and holds [data-qsl] parts" "got $got" eq "$(awk -F'|' '$3>=3{print $1"|"$2}' <<<"$got")" "true|true"
  check "$mode step 1 the path line holds $BAD (hydrated)" "" eq "$(ev "return document.querySelector('[data-not-found-line]')?.textContent.includes('$BAD')")" true
  ab screenshot "$SHOTS_DIR/uj-5-$mode-1.png" >/dev/null 2>&1

  # (2) the line starts with "Nothing at /writing/atlas." (it goes on after it)
  got="$(ev "return document.querySelector('[data-not-found-line]')?.textContent??''")"
  check "$mode step 2 the line starts 'Nothing at $BAD.'" "line: $got" eq "$([[ "$got" == "Nothing at $BAD."* ]] && echo yes)" yes

  # (3) no trail: 10 pointer steps across the card add no sticker img outside it. Touch has no pointer.
  if [ "$mode" = touch ]; then
    echo "SKIP touch step 3 has no pointer"
  else
    ev "window.__added=0;new MutationObserver((m)=>{for(const r of m)for(const n of r.addedNodes)if(n.nodeType===1){const l=[n,...n.querySelectorAll('img')].filter((x)=>x.matches('img[src*=\"/stickers/\"]')&&!x.closest('main figure'));window.__added+=l.length}}).observe(document.body,{childList:true,subtree:true});return 1" >/dev/null
    card="$(ev "const r=document.querySelector('main figure').getBoundingClientRect();return [r.left,r.top,r.right,r.bottom].map(Math.round).join(' ')")"
    set -- $card
    check "$mode step 3 the card has a measurable box (so the pointer path is real)" "card '$card'" awk -v l="${1:-0}" -v r="${3:-0}" 'BEGIN{exit !(r-l>100)}'
    ab mouse move "$1" "$2" >/dev/null 2>&1
    ab mouse move "$3" "$4" --steps 10 >/dev/null 2>&1
    ab mouse move "$(( $3 + 120 ))" "$(( $4 + 40 ))" --steps 10 >/dev/null 2>&1
    got="$(ev "return window.__added+'|'+document.querySelectorAll('[data-trail-overlay],[data-trail-item]').length+'|'+document.querySelectorAll('img[src*=\"/stickers/\"]').length")"
    check "$mode step 3 no sticker img added outside the card, no trail mounted" "got added|trail|imgs $got" eq "$(cut -d'|' -f1,2 <<<"$got")" "0|0"
    ab screenshot "$SHOTS_DIR/uj-5-$mode-3.png" >/dev/null 2>&1
  fi

  # keyboard failure path: skip link, main, the first Elsewhere link
  if [ "$mode" = keyboard ]; then
    ab press Tab >/dev/null 2>&1
    check "keyboard: the first Tab is the skip link" "" eq "$(ev "return document.activeElement.hasAttribute('data-skip-link')")" true
    ab press Enter >/dev/null 2>&1
    check "keyboard: Enter on the skip link moves focus to main" "" eq "$(ev "return document.activeElement.id")" main
    ab press Tab >/dev/null 2>&1
    got="$(ev "const a=document.activeElement;return [a.hasAttribute('data-not-found-row'),a.getAttribute('href'),!!a.closest('main')].join('|')")"
    check "keyboard: the next Tab stops on the first Elsewhere link, href=\"/\"" "got $got" eq "$got" "true|/|true"
  fi

  # (4) the palette: Ctrl+K (touch: the search button), the query, Enter (mouse click, touch tap)
  case "$mode" in
    touch) ab tap "[data-top-bar] > div > [data-search]" >/dev/null 2>&1 ;;
    *) ab press Control+k >/dev/null 2>&1 ;;
  esac
  check "$mode step 4 the palette opens" "" eq "$(until_open)" open
  got="$(first_hit)"
  check "$mode step 4 '$QUERY' puts the atlas article first" "got $got" eq "$got" "$TITLE"
  case "$mode" in
    touch) ab tap "[data-results] [role=listbox] [role=option]" >/dev/null 2>&1 ;;
    *) ab press Enter >/dev/null 2>&1 ;;
  esac
  got="$(landed)"
  check "$mode step 4 the result lands on $HREF with its h1" "got $got" eq "$got" "$HREF|$TITLE"
  ab screenshot "$SHOTS_DIR/uj-5-$mode-4.png" >/dev/null 2>&1
}

run_mode mouse 1440 900
run_mode keyboard 1440 900
run_mode touch 375 812
run_mode reduced-motion 1440 900

[ "$failed" = 0 ] && echo "ALL PASS" || { echo "SOME FAILED"; exit 1; }
