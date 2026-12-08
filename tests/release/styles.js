// E08 release gate (#97): page-side scans, evaluated once per page load by styles.sh (`ab eval "$(cat styles.js)"`), which then
// calls window.__rel.<rule>() and prints the result. Every rule returns one line `n=<violations> <item> ## <item>`, 20 items at most.
// GSAP tweens (inline styles, not visible to getAnimations) are out of scope: tests/e01/tokens.test.ts and src/motion/ease.ts pin their curve.
(() => {
  const CURVE = 'cubic-bezier(0.23, 1, 0.32, 1)';
  const DURATIONS = [150, 180, 400];
  // INV-2: colour lives in objects. Anything inside one is art, not chrome; [data-folder] is the series folder (its tabs paint bg-object-*).
  const OBJECT = 'img[src*="/stickers/"], [aria-label^="Cover for"], [data-qsl], svg[role=img], canvas, [data-folder]';
  // Pointer-only backdrops and the menu's delegating panel (aria-hidden or a container, the keyboard path is Esc and the real close button),
  // and the palette's listbox options (role=option, keyboard path is the combobox input with aria-activedescendant, results.tsx).
  const POINTER_ONLY = '[data-palette-scrim], [data-menu-scrim], [data-menu-panel], [role=option]';
  const NATIVE = 'button, a[href], input, select, textarea, summary, label';
  const SKIP_TAGS = /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|LINK|META|HEAD|TITLE)$/;

  const all = () => [document.documentElement, ...document.body.querySelectorAll('*')].filter((e) => !SKIP_TAGS.test(e.tagName));
  const shown = (e) => e.getClientRects().length > 0;
  const sel = (e) => {
    const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.') : '';
    const data = [...e.attributes].filter((a) => a.name.startsWith('data-')).slice(0, 2).map((a) => `[${a.name}]`).join('');
    return e.tagName.toLowerCase() + data + (cls ? '.' + cls : '');
  };
  // `scanned` is the sample size: styles.sh fails a rule that looked at zero elements (a pass that measured nothing).
  const report = (items, scanned) => {
    const list = [...new Set(items)];
    return `n=${list.length} scanned=${scanned} ${list.slice(0, 20).join(' ## ')}`;
  };

  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 1;
  const g = canvas.getContext('2d', { willReadFrequently: true });
  // Computed colours come as rgb(), color(srgb ...) (color-mix) or oklch(): parse the first two, let a canvas normalise the rest.
  const rgba = (v) => {
    let m = /^rgba?\(([^)]+)\)$/.exec(v);
    if (m) {
      const p = m[1].split(/[\s,/]+/).map(Number);
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    }
    m = /^color\(srgb ([^)]+)\)$/.exec(v);
    if (m) {
      const p = m[1].split(/[\s/]+/).map(Number);
      return [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1];
    }
    g.fillStyle = '#010203';
    g.fillStyle = v;
    if (g.fillStyle === '#010203') return null;
    g.clearRect(0, 0, 1, 1);
    g.fillRect(0, 0, 1, 1);
    const d = g.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  // D-3: alpha 0, achromatic (spread <= 3: Radix grays, white/black alpha, the --prose mix), or exactly #ffe52f / #e07a12.
  const allowed = (v) => {
    const c = rgba(v);
    if (!c) return false;
    const [r, gr, b] = c.map(Math.round);
    if (c[3] < 0.004 || Math.max(r, gr, b) - Math.min(r, gr, b) <= 3) return true;
    return (r === 255 && gr === 229 && b === 47) || (r === 224 && gr === 122 && b === 18);
  };
  const hasText = (e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.nodeValue.trim());

  const colours = () => {
    const bad = [];
    let scanned = 0;
    for (const e of all()) {
      if (!shown(e) || e.closest(OBJECT)) continue;
      scanned++;
      const cs = getComputedStyle(e);
      const props = [['background-color', 1]];
      if (hasText(e)) props.push(['color', 1]);
      for (const side of ['top', 'right', 'bottom', 'left']) props.push([`border-${side}-color`, parseFloat(cs.getPropertyValue(`border-${side}-width`)) > 0 && cs.getPropertyValue(`border-${side}-style`) !== 'none']);
      props.push(['outline-color', cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0]);
      props.push(['text-decoration-color', cs.textDecorationLine !== 'none']);
      if (e instanceof SVGElement) {
        if (cs.fill !== 'none') props.push(['fill', 1]);
        if (cs.stroke !== 'none') props.push(['stroke', 1]);
      }
      for (const [p, on] of props) {
        const v = cs.getPropertyValue(p);
        if (on && !allowed(v)) bad.push(`${sel(e)}|${p}|${v}`);
      }
    }
    return report(bad, scanned);
  };

  const top = (s) => s.split(/,(?![^(]*\))/).map((x) => x.trim());
  const ms = (s) => parseFloat(s) * (s.endsWith('ms') ? 1 : 1000);
  const durationBad = (d) => !DURATIONS.some((x) => Math.abs(x - d) < 1);
  // Declared (CSS) and running (document.getAnimations, which holds CSS transitions, CSS animations and Motion's WAAPI ones).
  // The running ones are recorded inside the page on every frame and on transitionrun/animationstart, so a 150ms transition is not missed.
  const seen = new Set();
  const run = (a) => {
    const t = a.effect && a.effect.getTiming && a.effect.getTiming();
    if (!t || typeof t.duration !== 'number' || t.duration === 0) return;
    const keys = a.effect.getKeyframes().slice(0, -1);
    const curved = t.easing === CURVE || (t.easing === 'linear' && keys.length > 0 && keys.every((k) => k.easing === CURVE));
    if (durationBad(t.duration) || !curved) {
      const name = a.transitionProperty || a.animationName || 'waapi';
      seen.add(`running ${name}|${Math.round(t.duration)}ms|${t.easing}${keys.map((k) => k.easing).join(',')}`);
    }
  };
  const sweep = () => document.getAnimations().forEach(run);
  document.addEventListener('transitionrun', sweep, true);
  document.addEventListener('animationstart', sweep, true);
  const tick = () => { sweep(); requestAnimationFrame(tick); };
  tick();

  const curves = () => {
    const bad = [...seen];
    const els = all();
    for (const e of els) {
      const cs = getComputedStyle(e);
      const kinds = [['transition', cs.transitionDuration, cs.transitionTimingFunction]];
      if (cs.animationName !== 'none') kinds.push(['animation', cs.animationDuration, cs.animationTimingFunction]);
      for (const [kind, durs, eases] of kinds) {
        const fns = top(eases);
        top(durs).forEach((d, i) => {
          const dur = ms(d);
          if (dur > 0 && (durationBad(dur) || fns[i % fns.length] !== CURVE)) bad.push(`${sel(e)}|${kind} ${Math.round(dur)}ms|${fns[i % fns.length]}`);
        });
      }
    }
    return report(bad, els.length);
  };

  // React 19 keeps the props on the element under __reactProps$<id>; native addEventListener calls are not visible from the page.
  // shortcut: a handler added with addEventListener is not seen, upgrade to CDP DOMDebugger.getEventListeners if one appears.
  const HANDLERS = ['onClick', 'onPointerDown', 'onPointerUp', 'onMouseDown', 'onTouchStart'];
  const clicks = () => {
    const bad = [];
    const found = [];
    for (const e of all()) {
      const key = Object.keys(e).find((k) => k.startsWith('__reactProps$'));
      const props = key ? e[key] : {};
      if (!HANDLERS.some((h) => typeof props[h] === 'function') && typeof e.onclick !== 'function') continue;
      found.push(sel(e));
      if (e !== document.documentElement && e !== document.body && !e.matches(NATIVE) && !e.matches(POINTER_ONLY)) bad.push(sel(e));
    }
    return report(bad, found.length);
  };

  const family = (e) => getComputedStyle(e).fontFamily.split(',')[0].replace(/["']/g, '').trim().toLowerCase();
  const fonts = () => {
    const bad = [];
    let scanned = 0;
    for (const e of all()) {
      if (!hasText(e) || !shown(e) || e.closest(OBJECT)) continue;
      scanned++;
      const f = family(e);
      // kbd is a UI keycap set in Inter by the sourcetms reference (12px), so only code, pre and samp must be mono.
      const code = !!e.closest('code, pre, samp');
      if (/pirata/.test(f) || (code ? !/jetbrains|mono/.test(f) : !/inter/.test(f))) bad.push(`${sel(e)}|${f}`);
    }
    return report(bad, scanned);
  };

  const signature = (e) => {
    if (!e) return 'absent';
    const cs = getComputedStyle(e);
    return [cs.color, cs.textDecorationLine, cs.textDecorationColor, cs.textUnderlineOffset].join('~');
  };
  const similarity = () => `link=${signature(document.querySelector('[data-article-body] p a'))}|tag=${signature(document.querySelector('[data-tag], [data-chip]'))}`;

  window.__rel = { colours, curves, clicks, fonts, similarity };
  return 'ok';
})()
