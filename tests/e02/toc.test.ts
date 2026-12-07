import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { Heading } from '../../src/content/headings';

// E02-REQ-05 / E02-REQ-06 (#48). The module is imported lazily so a missing export fails its own test (RED), not the suite.
const load = () => import('../../src/components/article/toc');
const source = readFileSync(path.resolve(__dirname, '../../src/components/article/toc.tsx'), 'utf8');

const headings: Heading[] = [
  { depth: 2, id: 'getting-trades-in', text: 'Getting trades in' },
  { depth: 3, id: 'reading-the-topic', text: 'Reading the topic' },
  { depth: 2, id: 'quality-gates', text: 'Quality gates' },
];

const markup = async (list: readonly Heading[] = headings): Promise<string> => {
  const { default: Toc } = await load();
  return renderToStaticMarkup(createElement(Toc, { headings: list }));
};

describe('Toc server markup (before the motion runtime)', () => {
  it('is a labelled nav with one plain #id link per heading, in document order', async () => {
    const html = await markup();
    expect(html).toMatch(/^<nav[^>]*aria-label="In this post"/);
    const hrefs = [...html.matchAll(/<a[^>]*href="([^"]*)"/g)].map((m) => m[1]);
    expect(hrefs).toEqual(['#getting-trades-in', '#reading-the-topic', '#quality-gates']);
    expect(html).toContain('>Getting trades in</a>');
  });

  it('is sticky, and every link is a 44px row (INV-6)', async () => {
    const html = await markup();
    expect(html).toMatch(/^<nav[^>]*class="[^"]*\bsticky\b/);
    const links = [...html.matchAll(/<a[^>]*class="([^"]*)"/g)].map((m) => m[1]);
    expect(links).toHaveLength(3);
    for (const cls of links) expect(cls).toMatch(/\bmin-h-11\b/);
  });

  it('marks h3 as a deeper level and marks no heading current before the runtime', async () => {
    const html = await markup();
    expect(html.match(/data-depth="3"/g)).toHaveLength(1);
    expect(html.match(/data-depth="2"/g)).toHaveLength(2);
    expect(html).not.toContain('aria-current');
  });

  it('renders nothing for an Article without headings', async () => {
    expect(await markup([])).toBe('');
  });
});

type Vars = {
  trigger: unknown;
  start: string;
  endTrigger: unknown;
  end: string | (() => number);
  onToggle: (self: { isActive: boolean }) => void;
} & Record<string, unknown>;

/** ScrollTrigger and ResizeObserver stand-ins that record what trackHeadings asked for. */
const harness = () => {
  const created: Array<{ vars: Vars; kill: ReturnType<typeof vi.fn> }> = [];
  const refresh = vi.fn();
  const ScrollTrigger = {
    create: (vars: Vars) => {
      const kill = vi.fn();
      created.push({ vars, kill });
      return { kill };
    },
    refresh,
    maxScroll: vi.fn(() => 2963),
  };
  const observers: Array<{ cb: () => void; disconnect: ReturnType<typeof vi.fn> }> = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      disconnect = vi.fn();
      constructor(cb: () => void) {
        observers.push({ cb, disconnect: this.disconnect });
      }
      observe() {}
    },
  );
  let height = 1000;
  const body = { getBoundingClientRect: () => ({ height }) } as unknown as Element;
  const items = ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id, el: { id } as unknown as Element }));
  const changes: Array<string | null> = [];
  return {
    created,
    refresh,
    observers,
    body,
    items,
    changes,
    setHeight: (h: number) => void (height = h),
    ScrollTrigger,
    runtime: { gsap: {}, ScrollTrigger, reduced: false } as never,
    toggle: (i: number, isActive: boolean) => created[i].vars.onToggle({ isActive }),
  };
};

describe('trackHeadings (E02-REQ-06, AC-5)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('window', {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const start = async (h = harness()) => {
    const { trackHeadings } = await load();
    const stop = trackHeadings(h.runtime, h.items, h.body, (id: string | null) => h.changes.push(id));
    return { h, stop };
  };

  it('creates one ScrollTrigger per heading, driven by onToggle only', async () => {
    const { h } = await start();
    expect(h.created).toHaveLength(5);
    h.created.forEach(({ vars }, i) => {
      expect(vars.trigger).toBe(h.items[i].el);
      expect(typeof vars.onToggle).toBe('function');
      for (const other of ['onUpdate', 'onEnter', 'onLeave', 'onEnterBack', 'onLeaveBack', 'scrub', 'pin']) {
        expect(vars).not.toHaveProperty(other);
      }
    });
  });

  it('runs each section from the reading line to the next heading, the last to one past the end of the page', async () => {
    const { h } = await start();
    h.created.forEach(({ vars }, i) => {
      // clamp(): a line the page cannot scroll to counts at the page end, so the last heading is current at the bottom
      expect(vars.start).toBe('clamp(top 25%)');
      if (i < 4) {
        expect(vars.endTrigger).toBe(h.items[i + 1].el);
        expect(vars.end).toBe('clamp(top 25%)');
      } else {
        expect(vars).not.toHaveProperty('endTrigger');
        expect(typeof vars.end).toBe('function');
        expect((vars.end as () => number)()).toBe(2964); // maxScroll + 1: progress 1 would end the section at the bottom
      }
    });
  });

  it('marks the heading whose section turns active and clears it when it ends', async () => {
    const { h } = await start();
    h.toggle(2, true);
    h.toggle(2, false);
    expect(h.changes).toEqual(['c', null]);
  });

  it('keeps the new heading when a jump activates it before the old one reports leaving', async () => {
    const { h } = await start();
    h.toggle(0, true);
    h.toggle(4, true); // anchor jump: the new section reports first
    h.toggle(0, false); // then the old one
    expect(h.changes).toEqual(['a', 'e']);
  });

  it('falls back to the heading that is still active, whatever the order they leave in', async () => {
    const { h } = await start();
    // the page end: the last two lines are clamped to the same scroll position, so both sections are active at once
    h.toggle(3, true);
    h.toggle(4, true);
    h.toggle(4, false); // scrolling back up leaves the last one first
    expect(h.changes).toEqual(['d', 'e', 'd']);
  });

  it('does not report a change that is none', async () => {
    const { h } = await start();
    h.toggle(1, true);
    h.toggle(1, true);
    h.toggle(3, false); // not active
    expect(h.changes).toEqual(['b']);
  });

  it('re-measures once, after a pause, when the body changes height (Inspect opens, fonts, images)', async () => {
    const { h } = await start();
    h.observers[0].cb(); // the observer's first call: same height, nothing to do
    vi.advanceTimersByTime(500);
    expect(h.refresh).not.toHaveBeenCalled();
    h.setHeight(1300);
    h.observers[0].cb();
    h.setHeight(1420);
    h.observers[0].cb();
    expect(h.refresh).not.toHaveBeenCalled();
    vi.advanceTimersByTime(500);
    expect(h.refresh).toHaveBeenCalledTimes(1);
  });

  it('cleans up: kills every trigger, stops observing and drops a pending re-measure', async () => {
    const { h, stop } = await start();
    h.setHeight(1300);
    h.observers[0].cb();
    stop();
    vi.advanceTimersByTime(500);
    expect(h.refresh).not.toHaveBeenCalled();
    expect(h.observers[0].disconnect).toHaveBeenCalled();
    for (const { kill } of h.created) expect(kill).toHaveBeenCalled();
  });
});

describe('scroll ownership (AC-5)', () => {
  it('has no scroll listener and no IntersectionObserver: ScrollTrigger owns the scroll', () => {
    expect(source).not.toMatch(/IntersectionObserver/);
    expect(source).not.toMatch(/['"`]scroll['"`]/);
    expect(source).not.toMatch(/\bonscroll\b|onScroll\b/i);
    expect(source).toMatch(/whenScrollMotion/);
  });
});

describe('keepMarkInView (#182)', () => {
  const box = (scrollTop: number) => ({ scrollTop, clientHeight: 204 });

  it('scrolls the list down to a marked row below its window and up to one above it', async () => {
    const { keepMarkInView } = await load();
    const down = box(0);
    keepMarkInView(down, { offsetTop: 250, offsetHeight: 38 });
    expect(down.scrollTop).toBe(84);
    const up = box(84);
    keepMarkInView(up, { offsetTop: 40, offsetHeight: 38 });
    expect(up.scrollTop).toBe(40);
  });

  it('leaves a row that is already in view where it is', async () => {
    const { keepMarkInView } = await load();
    const inside = box(30);
    keepMarkInView(inside, { offsetTop: 60, offsetHeight: 38 });
    expect(inside.scrollTop).toBe(30);
  });

  it('shows the title and first rows again once no row is marked', async () => {
    const { keepMarkInView } = await load();
    const scrolled = box(84);
    keepMarkInView(scrolled, null);
    expect(scrolled.scrollTop).toBe(0);
  });
});
