// Page-side half of tests/release/ux-laws.sh (E08 #98 part a). Evaluated once per page load (`ab eval --stdin < ux-laws.js`);
// ux-laws.sh then calls window.__ux.<fn>() and reads one line back: "<PASS|FAIL|SKIP>|<detail>", never a quote or a newline.
// The page's computed styles and DOM are the truth: no value is read from design.md. Laws: EXPERIENCE.md UX laws map.
(() => {
  const clean = (s) => String(s).replace(/["\\\n\r|]+/g, ' ').replace(/\s+/g, ' ').trim();
  const out = (status, detail) => `${status}|${clean(detail)}`;
  const sel = (e) => {
    const cls = typeof e.className === 'string' ? e.className.trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.') : '';
    const data = [...e.attributes].find((a) => a.name.startsWith('data-'));
    const text = (e.getAttribute('aria-label') || e.textContent || '').trim().slice(0, 24);
    return clean(`${e.tagName.toLowerCase()}${e.id ? '#' + e.id : ''}${cls ? '.' + cls : ''}${data ? '[' + data.name + ']' : ''} '${text}'`);
  };
  const visible = (e) => e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && e.getClientRects().length > 0;
  const inView = (e) => {
    const r = e.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  };
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
  const frame = () => new Promise((r) => requestAnimationFrame(() => r()));

  // Computed colours are rgb()/rgba() in Chrome; anything else (oklch, color()) goes through a canvas (as a11y.js).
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

  // The nav is rendered twice (rail.tsx and menu-sheet.tsx hold nav[aria-label=Site], one CSS-hidden): every read is scoped.
  const NAV = () => (innerWidth >= 768 ? '[data-rail] nav a' : '[data-menu-sheet] nav a');
  const CONTROLS = 'a[href], button, input, select, textarea, summary, [tabindex]:not([tabindex="-1"])';
  const MAX_NAV = 7;
  const path = () => location.pathname.replace(/\/+$/, '') || '/';

  const api = {
    // Hick: the rail (1440) or the opened menu sheet (375) lists 1..7 links.
    hick() {
      const n = document.querySelectorAll(NAV()).length;
      return out(n >= 1 && n <= MAX_NAV ? 'PASS' : 'FAIL', `links=${n} max=${MAX_NAV} width=${innerWidth}`);
    },

    // Serial position: scope rail | top | sheet. Writing is the first nav link (rail, sheet); Search is the last control
    // of the container, in DOM order (the closed top bar leaves out its menu sheet).
    serial(scope) {
      const box = document.querySelector({ rail: '[data-rail]', top: '[data-top-bar]', sheet: '[data-menu-sheet]' }[scope]);
      if (!box) return out('FAIL', `scope=${scope} container missing`);
      const controls = [...box.querySelectorAll(CONTROLS)].filter((e) => scope !== 'top' || !e.closest('[data-menu-sheet]'));
      const last = controls.at(-1);
      const first = scope === 'top' ? null : document.querySelector(NAV())?.textContent.trim();
      const ok = last?.matches('[data-search]') && (scope === 'top' || first === 'Writing');
      return out(ok ? 'PASS' : 'FAIL', `${scope === 'top' ? '' : `first=${first} `}last=${last ? sel(last) : 'none'} controls=${controls.length}`);
    },

    // Von Restorff, at rest: at most 1 of marker #ffe52f fill, a filled active chip, a sticker >= 56px in the viewport.
    // shortcut: the view is the first screen (scroll 0), a highlight further down the page is not counted; upgrade by
    // scrolling in viewport steps if a route gains one.
    highlights() {
      const hits = new Map();
      for (const e of document.querySelectorAll('body *')) {
        if (!inView(e) || !visible(e)) continue;
        const bg = rgba(getComputedStyle(e).backgroundColor);
        if (bg[3] === 0) continue;
        if (Math.round(bg[0]) === 255 && Math.round(bg[1]) === 229 && Math.round(bg[2]) === 47) hits.set(e, 'marker');
        else if (e.matches('[aria-pressed=true], [data-active]') && Math.max(...bg.slice(0, 3)) - Math.min(...bg.slice(0, 3)) > 3) hits.set(e, 'chip');
      }
      // Row glyphs are 14px (index rows, series members): the law means a sticker as the surprise.
      for (const e of document.querySelectorAll('img[src*="/stickers/"], svg image[href*="/stickers/"]')) {
        if (e.closest('[data-index-row], [data-series-member]') || !inView(e) || !visible(e)) continue;
        if (e.getBoundingClientRect().width >= 56) hits.set(e, 'sticker');
      }
      const list = [...hits].map(([e, k]) => `${k}:${sel(e)}`);
      if (list.length === 0) return out('SKIP', 'count=0 nothing to single out');
      return out(list.length === 1 ? 'PASS' : 'FAIL', `count=${list.length} ${list.join(' ; ')}`);
    },

    // Peak-end: the QSL end card, a next-read link after it, and that link the first focusable after the card.
    endCard() {
      const sec = document.querySelector('section[aria-label="End of article"]');
      if (!sec) return out('FAIL', 'no section[aria-label="End of article"]');
      const card = sec.querySelector('[data-qsl]');
      const links = [...sec.querySelectorAll('a[href^="/writing/"]')].filter((a) => card && card.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING);
      const firstFocusable = [...sec.querySelectorAll(CONTROLS)].find((e) => card && card.compareDocumentPosition(e) & Node.DOCUMENT_POSITION_FOLLOWING);
      const ok = card && card.getBoundingClientRect().height > 0 && links.length >= 1 && firstFocusable === links[0];
      return out(ok ? 'PASS' : 'FAIL', `qsl=${card ? 'yes' : 'no'} nextRead=${links.length ? links[0].getAttribute('href') : 'none'} firstFocusable=${firstFocusable ? sel(firstFocusable) : 'none'}`);
    },

    // Pragnanz: no element with a text child has a background-image (object art is flat fills in svg and canvas).
    pragnanz() {
      let checked = 0;
      const bad = [];
      for (const e of document.querySelectorAll('body *')) {
        if (e.closest('svg, canvas, script, style, noscript, template') || !visible(e)) continue;
        if (![...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) continue;
        checked++;
        if (getComputedStyle(e).backgroundImage !== 'none') bad.push(sel(e));
      }
      if (checked === 0) return out('FAIL', 'checked=0 no element with a text child');
      return out(bad.length ? 'FAIL' : 'PASS', `n=${bad.length} checked=${checked}${bad.length ? ' ' + bad.slice(0, 8).join(' ; ') : ''}`);
    },

    // Selective attention: nothing but the progress bar (and its track) is position: fixed and viewport-wide.
    fixedBars() {
      const bad = [];
      let fixed = 0;
      for (const e of document.querySelectorAll('body *')) {
        if (getComputedStyle(e).position !== 'fixed') continue;
        fixed++;
        if (e.closest('[inert]') || !visible(e) || e.matches('[data-progress-bar]') || e.querySelector('[data-progress-bar]')) continue;
        if (e.getBoundingClientRect().width >= innerWidth - 1) bad.push(sel(e));
      }
      return out(bad.length ? 'FAIL' : 'PASS', `n=${bad.length} fixed=${fixed}${bad.length ? ' ' + bad.join(' ; ') : ''}`);
    },

    // Paradox of the active user, 1 of 2: the visible search button declares its key.
    keyAttr() {
      const b = [...document.querySelectorAll('[data-search]')].find((e) => visible(e) && !e.closest('[inert]'));
      const k = b?.getAttribute('aria-keyshortcuts') ?? 'none';
      return out(/Control\+K/.test(k) ? 'PASS' : 'FAIL', `aria-keyshortcuts=${k}`);
    },
    // 2 of 2: after a keyboard Tab lands on it, is the search button focused (the tooltip opens on :focus-visible only)?
    searchFocused() {
      return document.activeElement?.matches('[data-search]') ? 'yes' : 'no';
    },
    // ... and the tooltip it opens (the focused button's aria-describedby, its active cell) names the key. Waits (limit 3s) for it to hold text.
    async tooltipHint() {
      let text = '';
      for (let i = 0; i < 60 && !text; i++) {
        const id = document.activeElement?.getAttribute('aria-describedby');
        text = (id && document.getElementById(id)?.querySelector('[data-tooltip-cell][data-active]')?.textContent.trim()) || '';
        if (!text) await sleep(50);
      }
      return out(/^Search\s*(Ctrl\s*K|⌘\s*K)$/.test(text) ? 'PASS' : 'FAIL', `tooltip=${text || 'none'}`);
    },

    // Mental model, 1 of 2: on a route a nav link owns (activeHref rule: `/` exact, else path === href or below it) exactly
    // one nav link carries aria-current and it is the owner. Other routes own no link: SKIP.
    navCurrent() {
      const links = [...document.querySelectorAll(NAV())];
      const p = path();
      const owners = links.filter((a) => {
        const h = new URL(a.href).pathname.replace(/\/+$/, '') || '/';
        return h === '/' ? p === '/' : p === h || p.startsWith(h + '/');
      });
      if (owners.length === 0) return out('SKIP', 'no nav link owns this route');
      const cur = links.filter((a) => a.hasAttribute('aria-current'));
      const ok = cur.length === 1 && owners.includes(cur[0]);
      return out(ok ? 'PASS' : 'FAIL', `current=${cur.length} owner=${owners.map((a) => a.getAttribute('href')).join(',')} width=${innerWidth}`);
    },
    // 2 of 2: article and series routes carry a breadcrumb with one aria-current=page crumb.
    crumb() {
      if (!/^\/(writing|series)\//.test(path())) return out('SKIP', 'no breadcrumb on this route');
      const n = document.querySelectorAll('nav[aria-label="Breadcrumb"] [aria-current=page]').length;
      return out(n === 1 ? 'PASS' : 'FAIL', `aria-current-crumbs=${n}`);
    },

    // Cognitive load: during a 5-step scroll no animation targets a node inside the article prose.
    async proseFrames() {
      const body = document.querySelector('[data-article-body]');
      if (!body) return out('SKIP', 'no article prose');
      const max = document.documentElement.scrollHeight - innerHeight;
      if (max <= 0) return out('FAIL', 'the page does not scroll, nothing measured');
      const seen = new Set();
      let samples = 0;
      for (let i = 1; i <= 5; i++) {
        scrollTo({ top: (max * i) / 5, behavior: 'instant' });
        for (let f = 0; f < 6; f++) {
          await frame();
          samples++;
          for (const a of document.getAnimations()) {
            const t = a.effect?.target;
            if (t && body.contains(t)) seen.add(`${a.constructor.name}:${a.animationName ?? a.transitionProperty ?? ''}@${sel(t)}`);
          }
        }
      }
      scrollTo({ top: 0, behavior: 'instant' });
      return out(seen.size === 0 ? 'PASS' : 'FAIL', `animations=${seen.size} steps=5 frames=${samples}${seen.size ? ' ' + [...seen].slice(0, 6).join(' ; ') : ''}`);
    },

    // Palette: the empty query, rows fully inside the scroller [data-results] (the listbox inside it does not scroll).
    paletteRows() {
      const box = document.querySelector('[data-palette-dialog] [data-results]');
      if (!box) return out('FAIL', 'no [data-results]');
      const br = box.getBoundingClientRect();
      const opts = [...box.querySelectorAll('[role=listbox] [role=option]')];
      const inside = opts.filter((o) => {
        const r = o.getBoundingClientRect();
        return r.top >= br.top - 1 && r.bottom <= br.bottom + 1;
      });
      const groups = [...box.querySelectorAll('[role=group]')].map((g) => document.getElementById(g.getAttribute('aria-labelledby'))?.textContent.trim() ?? '');
      const loose = opts.filter((o) => !o.closest('[role=group]')).length;
      const ok = inside.length >= 1 && inside.length <= 8 && groups.length >= 1 && groups.every(Boolean) && loose === 0;
      return out(ok ? 'PASS' : 'FAIL', `visible=${inside.length} total=${opts.length} max=8 groups=${groups.join(',')} ungrouped=${loose}`);
    },
    // Postel: pick, from the real index, the first heading with a 5+ letter word whose letters 2 and 3 differ; return that
    // word with letters 2 and 3 swapped (a distance-1 typo). The heading title is kept for typoListed().
    async pickTypo() {
      const { records } = await (await fetch('/search-index.json')).json();
      for (const r of records) {
        if (r.kind !== 'heading') continue;
        const w = (r.title.match(/[A-Za-z]{5,}/g) ?? []).find((x) => x[1].toLowerCase() !== x[2].toLowerCase());
        if (!w) continue;
        api.typo = { title: r.title.trim(), word: w, typo: w[0] + w[2] + w[1] + w.slice(3) };
        return api.typo.typo;
      }
      return '';
    },
    // Waits (limit 10s) until an option inside the group labelled Headings reads the picked heading.
    async typoListed() {
      const t = api.typo;
      if (!t) return out('FAIL', 'no heading with a 5+ letter word in /search-index.json');
      let seen = [];
      for (let i = 0; i < 200; i++) {
        const opts = [...document.querySelectorAll('[data-palette-dialog] [data-results] [role=group]')].filter(
          (g) => document.getElementById(g.getAttribute('aria-labelledby'))?.textContent.trim() === 'Headings',
        );
        seen = opts.flatMap((g) => [...g.querySelectorAll('[role=option]')].map((o) => o.textContent.trim()));
        if (seen.some((s) => s.includes(t.title))) return out('PASS', `typo=${t.typo} word=${t.word} heading="${t.title}" listed under Headings (${seen.length} rows)`);
        await sleep(50);
      }
      return out('FAIL', `typo=${t.typo} word=${t.word} heading=${t.title} not listed; Headings rows=${seen.length}`);
    },

    // --- part b: Doherty (response and loader timing) and Jakob (the keys and Back a reader already knows) ---------------

    // One recorder per page load (soft navigations keep `window`, so it survives a click on a rail link). t0 = the first
    // click or non-modifier keydown after reset(); t1 = the first DOM change after it. clicks / ins / ready feed the loader laws:
    // a click, the route loader node inserted, the pathname changing (the route committed).
    arm() {
      if (window.__uxr) return 'armed';
      const r = (window.__uxr = { t0: null, t1: null, clicks: [], ins: [], ready: [], path: location.pathname });
      const input = (e) => {
        if (e.type === 'click') r.clicks.push(performance.now());
        if (r.t0 === null && !['Control', 'Meta', 'Shift', 'Alt'].includes(e.key ?? '')) r.t0 = performance.now();
      };
      window.addEventListener('click', input, true);
      window.addEventListener('keydown', input, true);
      new MutationObserver((ms) => {
        const t = performance.now();
        if (r.t0 !== null && r.t1 === null) r.t1 = t;
        for (const m of ms) for (const n of m.addedNodes) if (n.nodeType === 1 && n.matches('[data-route-loader]')) r.ins.push(t);
        if (location.pathname !== r.path) {
          r.path = location.pathname;
          r.ready.push(t);
        }
      }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
      return 'armed';
    },
    reset() {
      Object.assign(window.__uxr, { t0: null, t1: null });
      return 'reset';
    },
    // Doherty: from the input to the first DOM or attribute change, under 400ms. Waits (limit 3s) for the change.
    async respond() {
      const r = window.__uxr;
      for (let i = 0; i < 60 && r.t1 === null; i++) await sleep(50);
      if (r.t0 === null) return out('FAIL', 'the click or key never reached the page');
      if (r.t1 === null) return out('FAIL', 'no DOM change within 3s of the input');
      const ms = Math.round(r.t1 - r.t0);
      return out(ms < 400 ? 'PASS' : 'FAIL', `first change ${ms}ms after the input, limit 400`);
    },
    // Doherty, slow side: one click on a throttled route inserts the loader once, at the 300ms gate (not before), and the
    // route commits after it. Times are ms from the click.
    loaderSlow() {
      const r = window.__uxr;
      const c = r.clicks.at(-1);
      const ins = r.ins.map((t) => Math.round(t - c));
      const ready = r.ready.map((t) => Math.round(t - c));
      const ok = ins.length === 1 && ins[0] >= 299 && ins[0] <= 600 && ready.length >= 1 && ready[0] >= ins[0];
      return out(ok ? 'PASS' : 'FAIL', `loader inserted ${ins.length}x at [${ins}]ms, route committed at [${ready}]ms, want one insert in 299..600ms before the commit`);
    },
    // Doherty, fast side: `want` clicks (and `want + 2` commits with Back and Forward) never insert the loader.
    loaderFast(want) {
      const r = window.__uxr;
      const slowest = Math.max(...r.ready.slice(0, r.clicks.length).map((t, i) => t - r.clicks[i]));
      const ok = r.ins.length === 0 && r.clicks.length === want && r.ready.length === want + 2;
      return out(ok ? 'PASS' : 'FAIL', `clicks=${r.clicks.length} commits=${r.ready.length} loader inserts=${r.ins.length} slowest commit ${Math.round(slowest)}ms`);
    },

    // Condition waits for the shell (limit 3s each).
    async until(fn, ms = 3000) {
      for (let i = 0; i < ms / 50; i++) {
        if (fn()) return true;
        await sleep(50);
      }
      return false;
    },
    async attrIs(selector, name, value) {
      const got = () => document.querySelector(selector)?.getAttribute(name) ?? '';
      const ok = await api.until(() => got() === value);
      return out(ok ? 'PASS' : 'FAIL', `${selector} ${name}=${got() || 'none'} want ${value}`);
    },
    // Mark the first usable match, so `ab click '[data-ux-target]'` has one target when the page holds many.
    mark(selector) {
      document.querySelectorAll('[data-ux-target]').forEach((e) => e.removeAttribute('data-ux-target'));
      const e = [...document.querySelectorAll(selector)].find((x) => visible(x) && !x.disabled && !x.closest('[inert]'));
      e?.setAttribute('data-ux-target', '');
      return e ? 'ok' : 'none';
    },
    // The first nav link that leaves this route.
    markNav() {
      document.querySelectorAll('[data-ux-target]').forEach((e) => e.removeAttribute('data-ux-target'));
      const e = [...document.querySelectorAll(NAV())].find((a) => (new URL(a.href).pathname.replace(/\/+$/, '') || '/') !== path() && visible(a));
      e?.setAttribute('data-ux-target', '');
      return e ? 'ok' : 'none';
    },
    theme: () => document.documentElement.getAttribute('data-theme') ?? '',

    // Jakob: Ctrl+K opens the palette with the input focused; Esc closes it.
    async paletteOpen() {
      const open = () => document.querySelector('dialog[data-palette-dialog][open]');
      const ok = await api.until(() => open() && document.activeElement?.matches('[data-palette-input]'));
      return out(ok ? 'PASS' : 'FAIL', ok ? 'dialog open, input focused' : `dialog open=${!!open()} focus=${document.activeElement ? sel(document.activeElement) : 'none'}`);
    },
    async paletteClosed() {
      const ok = await api.until(() => !document.querySelector('dialog[data-palette-dialog][open]'));
      return out(ok ? 'PASS' : 'FAIL', ok ? 'dialog closed' : 'dialog still open 3s after Esc');
    },
    async menuClosed() {
      const ok = await api.until(() => document.querySelector('[data-menu-sheet]')?.dataset.open !== 'true');
      return out(ok ? 'PASS' : 'FAIL', ok ? 'menu sheet closed' : 'menu sheet still open 3s after Esc');
    },
    // The wordmark (rail at 1440, top bar at 375) links to /.
    wordmark() {
      const a = [...document.querySelectorAll('a[data-wordmark]')].find((x) => visible(x) && !x.closest('[inert]'));
      const h = a ? new URL(a.href).pathname : 'none';
      return out(h === '/' ? 'PASS' : 'FAIL', `wordmark href=${h}`);
    },

    // Back restores the place: leave() notes scrollY and clicks the next-read link; backCheck() runs after `ab back`, waits
    // (limit 10s) for scrollY to land within 50px of the note and hold still for two reads 100ms apart.
    scrollTo60() {
      scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * 0.6, behavior: 'instant' });
      return 'ok';
    },
    leave() {
      const a = document.querySelector('section[aria-label="End of article"] a[href^="/writing/"]');
      if (!a) return 'none';
      sessionStorage.setItem('__uxSaved', String(Math.round(scrollY)));
      a.click();
      return a.getAttribute('href');
    },
    async backCheck() {
      const saved = Number(sessionStorage.getItem('__uxSaved'));
      let prev = -1;
      let same = 0;
      for (let i = 0; i < 100 && !(same >= 2 && Math.abs(prev - saved) <= 50); i++) {
        await sleep(100);
        const y = Math.round(scrollY);
        same = y === prev ? same + 1 : 0;
        prev = y;
      }
      return out(saved > 0 && Math.abs(prev - saved) <= 50 ? 'PASS' : 'FAIL', `saved=${saved} after Back=${prev} diff=${Math.abs(prev - saved)} limit 50`);
    },
    inspectOpen() {
      const d = document.querySelector('details[data-inspect]');
      return d ? out(d.open ? 'PASS' : 'FAIL', `first inspect block open=${d.open}`) : out('SKIP', 'no inspect block on this article');
    },
  };
  window.__ux = api;
})();
