#!/usr/bin/env bash
# Shared e2e helper (E02 retro A7, E01 R8): every visible match of the given selectors is at least 44 x 44 and, after keyboard
# focus (Tab), its focus ring stays inside its nearest clipping ancestor, at 375 and 1440 wide.
# Source it AFTER the script defines `ab` (agent-browser --session "$SESSION" "$@"), `ev` (prints an eval's result) and
# `check` (check <name> <detail> <test command...>, prints PASS/FAIL), then:
#   assert_targets '[data-theme-toggle]' '[data-search]'            # opens $BASE_URL$TARGETS_PATH (default /) at each size
# A selector with no visible match at a size fails (a check over zero samples proves nothing); a match Tab never reaches
# within 100 presses fails.
# shortcut: the ring is the outline (width + offset) and the box-shadow offsets plus spread, blur and pseudo-element rings are
# not measured; the clip box is the ancestor's border box. Upgrade when a control draws its ring another way.

assert_targets() { # assert_targets <selector>...
  local vp w h i n total seen presses sel q list res idx msg
  local sels=("$@") js="[" fails small
  for sel in "${sels[@]}"; do q=${sel//\\/\\\\}; q=${q//\"/\\\"}; js+="\"$q\","; done
  js+="]"
  for vp in "375 812" "1440 900"; do
    set -- $vp; w=$1; h=$2
    ab open about:blank >/dev/null 2>&1
    ab set viewport "$w" "$h" >/dev/null 2>&1
    ab open "$BASE_URL${TARGETS_PATH:-/}" >/dev/null 2>&1 || ab open "$BASE_URL${TARGETS_PATH:-/}" >/dev/null 2>&1
    ab wait --load load >/dev/null 2>&1
    # per selector: "<visible count>|<WxH of every box under 44 x 44>"; a match under [inert] or display:none is not a target
    list="$(ev "const S=$js;return S.map((s)=>{const m=[...document.querySelectorAll(s)].filter((e)=>e.checkVisibility()&&!e.closest('[inert]'));const small=m.map((e)=>e.getBoundingClientRect()).filter((r)=>r.width<44||r.height<44).map((r)=>Math.round(r.width*10)/10+'x'+Math.round(r.height*10)/10);return m.length+'|'+small.join(' ')}).join(';')")"
    total=0; i=0
    IFS=';' read -ra rows <<<"$list"
    for sel in "${sels[@]}"; do
      n=${rows[$i]%%|*}; small=${rows[$i]#*|}; total=$((total + n)); i=$((i + 1))
      check "target $sel at ${w}px has at least one visible match" "got ${n:-none}" test "${n:-0}" -ge 1
      check "target $sel at ${w}px boxes are at least 44x44" "$small" test -z "$small"
    done
    # Tab through the page once; every match is judged the first time it holds focus
    ev "document.activeElement.blur(); window.scrollTo(0, 0); window.__seen = new Set(); return 1" >/dev/null
    fails=(); seen=0; presses=0
    while [ "$seen" -lt "$total" ] && [ "$presses" -lt 100 ]; do
      ab press Tab >/dev/null 2>&1; presses=$((presses + 1))
      res="$(ev "const S=$js;const el=document.activeElement;const i=S.findIndex((s)=>el.matches(s));if(i<0||window.__seen.has(el))return '-';window.__seen.add(el);
const cs=getComputedStyle(el),r=el.getBoundingClientRect();let g={l:0,t:0,r:0,b:0};
if(cs.outlineStyle!=='none'&&parseFloat(cs.outlineWidth)>0){const o=parseFloat(cs.outlineWidth)+parseFloat(cs.outlineOffset);g={l:o,t:o,r:o,b:o}}
for(const sh of (cs.boxShadow==='none'?[]:cs.boxShadow.match(/(?:rgba?\([^)]*\)|[^,])+/g))){if(/inset/.test(sh))continue;const n=sh.replace(/rgba?\([^)]*\)/,'').match(/-?[\d.]+px/g)||[];const [x,y,,sp]=n.map(parseFloat);const s=sp||0;g={l:Math.max(g.l,s-x),t:Math.max(g.t,s-y),r:Math.max(g.r,s+x),b:Math.max(g.b,s+y)}}
if(!g.l&&!g.t&&!g.r&&!g.b)return i+'|no focus ring (no outline, no outer box-shadow)';
let p=el.parentElement,c=null;while(p&&p!==document.documentElement){const t=getComputedStyle(p);if(t.overflowX!=='visible'||t.overflowY!=='visible'){c=p.getBoundingClientRect();break}p=p.parentElement}
const box=c?{l:c.left,t:c.top,r:c.right,b:c.bottom}:{l:0,t:-1e9,r:innerWidth,b:1e9};
const L=r.left-g.l,T=r.top-g.t,R=r.right+g.r,B=r.bottom+g.b,e=0.5;
return i+'|'+(L>=box.l-e&&T>=box.t-e&&R<=box.r+e&&B<=box.b+e?'ok':'ring '+[L,T,R,B].map(Math.round)+' leaves '+(c?p.tagName.toLowerCase()+' ':'the viewport ')+[box.l,box.t,box.r,box.b].map(Math.round))")"
      [ "$res" = "-" ] && continue
      idx=${res%%|*}; msg=${res#*|}; seen=$((seen + 1))
      [ "$msg" = ok ] || fails[$idx]+="${fails[$idx]:+; }$msg"
    done
    i=0
    for sel in "${sels[@]}"; do
      check "target $sel at ${w}px focus ring stays inside its clipping ancestor" "${fails[$i]-}" test -z "${fails[$i]-}"
      i=$((i + 1))
    done
    check "target every visible match at ${w}px is reached by Tab (min $total)" "reached $seen of $total in $presses presses" test "$total" -ge 1 -a "$seen" -eq "$total"
  done
}
