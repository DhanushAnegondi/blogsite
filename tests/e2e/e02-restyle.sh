#!/usr/bin/env bash
# #190 [a] AC-2 / AC-3: the article route sets type and column like the sourcetms.com note (docs/references/sourcetms.md 7).
# AC-2: computed size / line-height / weight / tracking / style / family of h1, lead, body p, h2, h3, li, blockquote,
# inline code and figcaption at 1440, 1280 and 375 on the UJ-1 fixture, against the section 7 values.
# AC-3: our text column against the reference's, read live in the same session at the same viewport (+-2px), and against
# the shell formula (rail rect, never the --sidebar-w string); no horizontal scroll at 320. Absolute widths are compared (issue 197):
# both pages carry the default scrollbar, ours thin like the reference (html scrollbar-width: thin).
# [ACK] the reference's live values are printed beside ours and must still equal section 7.
# Needs a server on the fixtures: CONTENT_DIR=tests/fixtures/content npm run dev -- -p 3101
# Env: BASE_URL (default http://localhost:3101). No -e: every check prints PASS/FAIL; exit 1 when one fails.
set -uo pipefail

BASE_URL="${BASE_URL:-http://localhost:3101}"
REF="${REF_URL:-https://sourcetms.com/notes/what-it-would-take-for-gemini-to-win}"
SESSION="$(agent-browser session id --scope worktree --prefix e02-restyle)"
ARTICLE=/writing/uj1-fixture
failed=0

check() { # check <name> <detail on failure> <test command...>
  local name="$1" detail="$2"
  shift 2
  if "$@"; then echo "PASS $name"; else echo "FAIL $name${detail:+: $detail}"; failed=1; fi
}
ab() { agent-browser --session "$SESSION" "$@"; }
ev() { printf '(() => {\n%s\n})()' "$1" | ab eval --stdin 2>/dev/null | tr -d '"' | tr -d '\r'; }
eq() { [ "$1" = "$2" ]; }
near() { awk -v a="$1" -v b="$2" -v t="$3" 'BEGIN{d=a-b;if(d<0)d=-d;exit !(d<=t)}'; }
trap 'ab close >/dev/null 2>&1 || true' EXIT

fresh() { # fresh <url> <width> <height>
  ab open about:blank >/dev/null 2>&1
  ab set viewport "$2" "$3" >/dev/null 2>&1
  ab open "$1" >/dev/null 2>&1 || ab open "$1" >/dev/null 2>&1
  ab wait --load load >/dev/null 2>&1
  ab wait --fn "document.fonts.status === 'loaded'" >/dev/null 2>&1
}

# size/line-height/weight/letter-spacing/style/first family token of the first match, or "none".
STYLE='const st = (sel) => { const e = document.querySelector(sel); if (!e) return "none"; const c = getComputedStyle(e);
  return [c.fontSize, c.lineHeight, c.fontWeight, c.letterSpacing, c.fontStyle, c.fontFamily.split(",")[0].replace(/"/g, "").trim().toLowerCase()].join("/"); };'

# Ours: element -> selector. Reference: the same element on the live note (h3 and blockquote are not in that note).
OURS=(
  "h1|main h1"
  "lead|[data-article-body] > p"
  "body|[data-article-body] > p ~ p"
  "h2|[data-article-body] h2"
  "h3|[data-article-body] h3"
  "li|[data-article-body] > :is(ul,ol) > li"
  "blockquote|[data-article-body] blockquote"
  "code|article p > code:not([data-code-morph])"
  "figcaption|[data-article-body] figcaption"
)
REFSEL=(
  "h1|main h1"
  "lead|.article-body-clean > p"
  "body|.article-body-clean > p ~ p"
  "h2|.article-body-clean h2"
  "li|.article-body-clean > :is(ul,ol) > li"
  "figcaption|figcaption"
)

# Section 7 / 6 values: size/line-height/weight/tracking/style/family. Inline code is 0.875em of the 17px body.
want() { # want <element> <width>
  local phone=0; [ "$2" -lt 768 ] && phone=1
  case "$1" in
    h1) [ $phone = 1 ] && echo "27px/31.86px/600/-0.648px/normal/inter" || echo "18px/24.3px/500/-0.216px/normal/inter" ;;
    lead) echo "18px/28.8px/400/-0.198px/normal/inter" ;;
    body) echo "17px/28.05px/400/-0.187px/normal/inter" ;;
    li) echo "17px/28.05px/400/-0.084px/normal/inter" ;; # tracking measured live: the reference lists keep the 14px UI -0.006em
    h2) [ $phone = 1 ] && echo "20px/26px/600/-0.4px/normal/inter" || echo "16px/20.8px/600/-0.32px/normal/inter" ;;
    h3) [ $phone = 1 ] && echo "18px/24.3px/600/-0.36px/normal/inter" || echo "15px/20.25px/600/-0.3px/normal/inter" ;;
    blockquote) echo "17px/28.05px/400/-0.187px/italic/inter" ;;
    code) echo "14.875px/28.05px/400/-0.187px/normal/mono" ;;
    figcaption) echo "12px/16.5px/400/0.01px/normal/inter" ;;
  esac
}
# The family token is matched loosely for code: any monospace stack ("ui-monospace", "jetbrains mono", ...).
same() { # same <got> <want>
  if [ "${2##*/}" = mono ]; then [ "${1%/*}" = "${2%/*}" ] && printf '%s' "${1##*/}" | grep -qiE 'mono|courier|consolas|menlo'; else [ "$1" = "$2" ]; fi
}

for W in 1440 1280 375; do
  H=900; [ "$W" = 375 ] && H=812
  fresh "$REF" "$W" "$H"
  declare -A ref=()
  for pair in "${REFSEL[@]}"; do ref[${pair%%|*}]="$(ev "$STYLE return st('${pair#*|}');")"; done
  # Layout width = what is left after the scrollbar. Headless Chrome reports documentElement.clientWidth = innerWidth,
  # so the shell formula below reads body.clientWidth.
  refcol="$(ev 'const r = document.querySelector(".article-body-clean").getBoundingClientRect(); return r.left + "|" + r.width + "|" + document.querySelector("main").parentElement.getBoundingClientRect().width;')"

  fresh "$BASE_URL$ARTICLE" "$W" "$H"
  for pair in "${OURS[@]}"; do
    el="${pair%%|*}"
    got="$(ev "$STYLE return st('${pair#*|}');")"
    exp="$(want "$el" "$W")"
    echo "  $W $el ours=$got want=$exp ref=${ref[$el]:-n/a}"
    check "AC-2 $W $el type = sourcetms 7" "got $got" same "$got" "$exp"
    if [ -n "${ref[$el]:-}" ]; then
      check "ACK $W $el reference still = sourcetms 7" "ref $got -> ${ref[$el]}" same "${ref[$el]}" "$exp"
    fi
  done

  col="$(ev 'const b = document.querySelector("[data-article-body]").getBoundingClientRect(); return b.left + "|" + b.width + "|" + document.body.clientWidth;')"
  echo "  $W column ours left|width|layout=$col ref left|width|layout=$refcol"
  # Absolute widths, no layout-width equalisation: a reader's scrollbar is part of what narrows the column (html scrollbar-width thin).
  ours_w="$(awk -v s="$col" 'BEGIN{split(s,a,"|"); print a[2]}')"
  ref_w="$(awk -v s="$refcol" 'BEGIN{split(s,a,"|"); print a[2]}')"
  check "AC-3 $W text column = reference column (+-2px, default scrollbar on both)" "column width: ours $ours_w ref $ref_w" near "$ours_w" "$ref_w" 2
  col="${col%|*}"
  if [ "$W" != 375 ]; then
    form="$(ev 'const r = document.querySelector("[data-rail]").getBoundingClientRect(); return (document.body.clientWidth - 2 * r.width - 80) + "|" + (r.right + 40);')"
    check "AC-3 $W column width = layout width - 2 x rail - 80 (+-1px)" "want ${form%%|*} got ${col#*|}" near "${col#*|}" "${form%%|*}" 1
    check "AC-3 $W column left = rail right + 40 (+-1px)" "want ${form#*|} got ${col%%|*}" near "${col%%|*}" "${form#*|}" 1
  fi
  unset ref
done

fresh "$BASE_URL$ARTICLE" 320 700
sw="$(ev 'return document.documentElement.scrollWidth + "|" + innerWidth;')"
check "AC-3 320 no horizontal scroll" "scrollWidth|innerWidth $sw" awk -v s="$sw" 'BEGIN{split(s,a,"|"); exit !(a[1] <= a[2])}'

[ $failed = 0 ] && echo "ALL PASS" || echo "SOME FAILED"
exit $failed
