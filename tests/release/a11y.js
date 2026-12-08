// Page-side half of tests/release/a11y.sh (E08 #96). Evaluated once per page load (`ab eval --stdin < a11y.js`); a11y.sh then
// calls window.__a11y.<fn>() and reads one line back: "<checked>|<violations>|<item>;;<item>", never a quote or a newline.
// The page's computed styles are the truth: no colour or size is read from design.md.
(() => {
  const clean = (s) => String(s).replace(/["\\\n\r|;]+/g, ' ').replace(/\s+/g, ' ').trim();
  const sel = (e) => {
    const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.') : '';
    const data = [...e.attributes].find((a) => a.name.startsWith('data-'));
    const text = (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 24);
    return clean(`${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${cls ? '.' + cls : ''}${data ? '[' + data.name + ']' : ''} '${text}'`);
  };
  const pack = (checked, items) => `${checked}|${items.length}|${items.slice(0, 20).join(';;')}`;
  const visible = (e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && e.getClientRects().length > 0;

  // Colours: computed values are rgb()/rgba() in Chrome; anything else (oklch, color()) goes through a canvas.
  const ctx = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const rgba = (c) => {
    const m = /^rgba?\(([^)]+)\)$/.exec(c);
    if (m) {
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat);
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    }
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = c;
    ctx.fillRect(0, 0, 1, 1);
    const d = ctx.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const over = (top, under) => {
    const a = top[3] + under[3] * (1 - top[3]);
    return a === 0 ? [0, 0, 0, 0] : [0, 1, 2].map((i) => (top[i] * top[3] + under[i] * under[3] * (1 - top[3])) / a).concat(a);
  };
  const lum = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
  const lin = (v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  const hex = (c) => '#' + c.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

  // Skipped as object art or unmeasurable: text that is part of an image carries its contrast in the image.
  const ART = 'img, svg, canvas, [aria-label^="Cover for"], [data-qsl], svg[role=img]';
  const NOT_TEXT = 'script, style, noscript, template, option';

  // shortcut: ancestor opacity multiplies each layer's alpha instead of compositing each opacity group, close enough for
  // fades of one or two layers; upgrade if a page nests translucent groups. A background-image or gradient on any ancestor
  // is unresolvable here and skips the element (the Fable gate looks at those).
  function colours(e) {
    const chain = [];
    for (let n = e; n; n = n.parentElement) chain.unshift(n);
    let op = 1;
    const layers = [];
    for (const n of chain) {
      const cs = getComputedStyle(n);
      op *= parseFloat(cs.opacity);
      if (cs.backgroundImage !== 'none') return null;
      const bg = rgba(cs.backgroundColor);
      layers.push([bg[0], bg[1], bg[2], bg[3] * op]);
    }
    const dark = /^dark/.test(getComputedStyle(document.documentElement).colorScheme);
    let base = dark ? [18, 18, 18, 1] : [255, 255, 255, 1];
    for (const l of layers) base = over(l, base);
    const fg = rgba(getComputedStyle(e).color);
    return { fg: over([fg[0], fg[1], fg[2], fg[3] * op], base), bg: base };
  }

  function contrast() {
    const bad = [];
    let checked = 0;
    const seen = new Set();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let t = walker.nextNode(); t; t = walker.nextNode()) {
      const e = t.parentElement;
      if (!e || seen.has(e) || !t.nodeValue.trim()) continue;
      seen.add(e);
      if (e.closest(NOT_TEXT) || e.closest('[aria-hidden=true]') || e.closest(ART) || e.closest(':disabled, [aria-disabled=true]')) continue;
      if (!visible(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.width <= 1 || r.height <= 1) continue; // sr-only text is not on screen
      const c = colours(e);
      if (!c) continue;
      checked++;
      const ratio = (Math.max(lum(c.fg), lum(c.bg)) + 0.05) / (Math.min(lum(c.fg), lum(c.bg)) + 0.05);
      if (ratio < 4.5) bad.push(`${sel(e)}|${ratio.toFixed(2)}|${hex(c.fg)}|${hex(c.bg)}`);
    }
    return pack(checked, bad);
  }

  // A concept term (data-concept, issue 246 and lead ruling L10) is a button whose 44px hit band is a pseudo-element around
  // a smaller box: it passes when elementFromPoint across a 44px band centred on each line box returns the button.
  function band(e, r, half = 21) {
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height / 2;
    const hit = (x, y) => {
      const h = document.elementFromPoint(x, y);
      return h && e.contains(h);
    };
    for (let i = -8; i <= 8; i++) {
      const d = (i / 8) * half;
      if (!hit(cx, cy + d) || !hit(cx + d, cy)) return false;
    }
    return true;
  }

  // WCAG 2.5.8 inline exception: an inline link inside a sentence (a paragraph or list item with other text around it,
  // as in [data-article-body] p a and li a) is exempt. shortcut: any text outside links counts as a sentence; upgrade if a
  // list item of one link plus a meta label shows up as exempt.
  function inProse(e) {
    if (e.matches('[data-article-body] p a, [data-article-body] li a')) return true; // a flex li blockifies its link
    if (getComputedStyle(e).display !== 'inline') return false;
    const block = e.closest('p, li, dd, blockquote');
    if (!block) return false;
    const links = [...block.querySelectorAll('a')].reduce((n, a) => n + a.textContent.length, 0);
    return block.textContent.trim().length - links >= 3;
  }

  function targets(width) {
    const bad = [];
    let checked = 0;
    const small = width >= 768 ? 'nav[aria-label=Site] a, [data-index-row], [data-series-member], [data-source-link]' : null; // lead rulings 184, L2 (issue 316: series rows share the index-row pattern) and L3 (issue 351: a source link's box is the 29.35px row pitch), design.md Fitts: 24px
    for (const e of document.querySelectorAll('a[href], button, input, textarea, select, summary, [role=button]')) {
      if (!visible(e) || e.closest('[inert]') || (e.type === 'hidden')) continue;
      if (inProse(e)) continue;
      const r = e.getBoundingClientRect();
      if (r.width <= 1 && r.height <= 1) continue; // sr-only until focused; the focus walk covers it
      checked++;
      if (e.matches('[data-concept]')) {
        e.scrollIntoView({ block: 'center' }); // elementFromPoint only sees the viewport
        const missed = [...e.getClientRects()].filter((q) => q.width > 0 && q.height > 0 && !band(e, q));
        if (missed.length) bad.push(`${sel(e)}|band ${Math.round(missed[0].width)}x${Math.round(missed[0].height)} not a 44px hit band`);
        continue;
      }
      // Footer links from 768 up are the reference's 21px rows at pitch 24.5 (lead decision, issue 317 round 3): the hit area is a
      // 24px band centred on the row (WCAG 2.5.8 AA), not the 44px phone rule; the pitch keeps neighbouring bands from touching.
      if (width >= 768 && e.matches('footer a')) {
        e.scrollIntoView({ block: 'center' });
        if (!band(e, e.getBoundingClientRect(), 11.5)) bad.push(`${sel(e)}|footer link has no 24px hit band`);
        continue;
      }
      const min = small && e.matches(small) ? 24 : 44;
      if (r.width < min || r.height < min) bad.push(`${sel(e)}|${Math.round(r.width * 10) / 10}x${Math.round(r.height * 10) / 10} want ${min}`);
    }
    return pack(checked, bad);
  }

  // One Tab stop: the focused element must draw an outline of at least 2px or a box-shadow. Returns
  // "<stop|end>|<ok|bad>|<detail>"; end is focus back on the body or on the first stop (the page is done).
  function focusRing() {
    const e = document.activeElement;
    if (!e || e === document.body || e === document.documentElement) return 'end|ok|body';
    if (window.__a11yFirst === e) return 'end|ok|first';
    window.__a11yFirst ||= e;
    const cs = getComputedStyle(e);
    const ok = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2) || cs.boxShadow !== 'none';
    return `stop|${ok ? 'ok' : 'bad'}|${sel(e)} outline=${cs.outlineStyle} ${cs.outlineWidth} shadow=${cs.boxShadow === 'none' ? 'none' : 'yes'}`;
  }

  function resetFocus() {
    document.activeElement?.blur();
    window.scrollTo(0, 0);
    window.__a11yFirst = null;
    return 'ok';
  }

  // The accessibility floor: one h1, one main, and the banner, site nav and footer landmarks.
  function floor() {
    const count = (s) => document.querySelectorAll(s).length;
    const bad = [];
    if (count('h1') !== 1) bad.push(`h1 count ${count('h1')}`);
    if (count('main') !== 1) bad.push(`main count ${count('main')}`);
    for (const s of ['header', 'nav[aria-label="Site"]', 'footer']) if (count(s) < 1) bad.push(`missing ${s.replace(/"/g, '')}`);
    return pack(5, bad);
  }

  // Scrolls the page once so scroll-triggered fades have run, then waits until nothing animates (bounded).
  async function reveal() {
    const step = Math.max(200, innerHeight * 0.8);
    for (let y = 0, n = 0; y < document.documentElement.scrollHeight && n < 80; y += step, n++) {
      window.scrollTo(0, y);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    }
    window.scrollTo(0, 0);
    for (let i = 0; i < 120 && document.getAnimations().length > 0; i++) await new Promise((r) => requestAnimationFrame(r));
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    return 'ok';
  }

  window.__a11y = { contrast, targets, focusRing, resetFocus, floor, reveal, theme: () => document.documentElement.dataset.theme || 'none' };
  return 'ready';
})()
