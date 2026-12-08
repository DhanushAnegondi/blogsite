import { readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const disposers: Array<ReturnType<typeof vi.fn>> = [];
const whenScrollMotion = vi.fn(() => {
  const stop = vi.fn();
  disposers.push(stop);
  return stop;
});
vi.mock('../../src/motion/scroll', () => ({ whenScrollMotion }));

const { RISE, registerRise, riseRows } = await import('../../src/motion/rise');
const source = readFileSync(path.resolve(__dirname, '../../src/motion/rise.ts'), 'utf8');

type Listener = (e: unknown) => void;
type Row = { top: number; listeners: Map<string, Listener>; focus: () => void } & Record<string, unknown>;
const row = (top: number): Row => {
  const listeners = new Map<string, Listener>();
  const self: Row = {
    top,
    listeners,
    focus: () => listeners.get('focusin')?.({ currentTarget: self }),
    getBoundingClientRect: () => ({ top, bottom: top + 44 }),
    addEventListener: (type: string, fn: Listener) => void listeners.set(type, fn),
    removeEventListener: (type: string) => void listeners.delete(type),
  };
  return self;
};
const asEls = (rows: Row[]) => rows as unknown as HTMLElement[];

/** gsap and ScrollTrigger stand-ins that record what the setup asked for. */
const runtime = () => {
  const log = {
    set: [] as unknown[][],
    to: [] as unknown[][],
    kill: [] as unknown[],
    batch: [] as unknown[][],
  };
  const gsap = {
    set: (...a: unknown[]) => void log.set.push(a),
    to: (...a: unknown[]) => void log.to.push(a),
    killTweensOf: (t: unknown) => void log.kill.push(t),
  };
  const refresh: Listener[] = [];
  const ScrollTrigger = {
    batch: (...a: unknown[]) => (log.batch.push(a), []),
    addEventListener: (type: string, fn: Listener) => void (type === 'refresh' && refresh.push(fn)),
    removeEventListener: (type: string, fn: Listener) => void (type === 'refresh' && refresh.splice(refresh.indexOf(fn), 1)),
  };
  return { log, gsap, ScrollTrigger, refresh } as unknown as {
    log: typeof log;
    refresh: Listener[];
    gsap: Parameters<typeof riseRows>[0]['gsap'];
    ScrollTrigger: Parameters<typeof riseRows>[0]['ScrollTrigger'];
  };
};
const vars = (call: unknown[]) => call[1] as Record<string, unknown>;

describe('rise on enter', () => {
  let resize: Listener[];
  let docHeight: number;
  beforeEach(() => {
    resize = [];
    docHeight = 800;
    vi.stubGlobal('innerHeight', 800);
    vi.stubGlobal('scrollY', 0);
    vi.stubGlobal('document', {
      documentElement: {
        get scrollHeight() {
          return docHeight;
        },
      },
    });
    vi.stubGlobal('addEventListener', (type: string, fn: Listener) => void (type === 'resize' && resize.push(fn)));
    vi.stubGlobal('removeEventListener', (type: string, fn: Listener) => void (type === 'resize' && resize.splice(resize.indexOf(fn), 1)));
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    disposers.length = 0;
    whenScrollMotion.mockClear();
  });

  it('timings match sourcetms: 10px, 200ms, site ease, 40ms apart', () => {
    expect(RISE).toMatchObject({
      y: 10,
      duration: 0.2,
      ease: 'site',
      stagger: 0.04,
    });
  });

  it('rows at or above the fold never get a from state, rows below do', () => {
    const rt = runtime();
    const [seen, edge, hidden] = [row(100), row(799), row(800)];
    riseRows({ ...rt, reduced: false }, asEls([seen, edge, hidden]));
    expect(rt.log.set).toHaveLength(1);
    expect(rt.log.set[0][0]).toEqual([hidden]);
    expect(vars(rt.log.set[0])).toMatchObject({ opacity: 0, y: 10 });
    expect(rt.log.batch[0][0]).toEqual([hidden]);
  });

  it('batch rises rows once, 200ms on the site ease, 40ms apart, clearing its inline styles', () => {
    const rt = runtime();
    const [a, b] = [row(900), row(950)];
    riseRows({ ...rt, reduced: false }, asEls([a, b]));
    const batchVars = vars(rt.log.batch[0]) as {
      once: boolean;
      start: string;
      onEnter: (els: Row[]) => void;
    };
    expect(batchVars.once).toBe(true);
    expect(batchVars.start).toBe(RISE.start);
    batchVars.onEnter([a, b]);
    expect(rt.log.to).toHaveLength(1);
    expect(rt.log.to[0][0]).toEqual([a, b]);
    expect(vars(rt.log.to[0])).toMatchObject({
      opacity: 1,
      y: 0,
      duration: 0.2,
      ease: 'site',
      clearProps: 'opacity,transform',
    });
  });

  it('rows start 40ms apart in DOM order; past the tenth they start together', () => {
    const rt = runtime();
    const rows = Array.from({ length: 12 }, (_, i) => row(900 + i * 44));
    riseRows({ ...rt, reduced: false }, asEls(rows));
    (vars(rt.log.batch[0]).onEnter as (els: Row[]) => void)(rows);
    const delay = vars(rt.log.to[0]).delay as (i: number) => number;
    expect([0, 1, 2, 9, 10, 11].map(delay)).toEqual([0, 0.04, 0.08, 0.36, 0.36, 0.36]);
  });

  it('rows a jump scrolled past take their end state and do not delay the visible ones', () => {
    const rt = runtime();
    const [gone, seen] = [row(-300), row(900)];
    riseRows({ ...rt, reduced: false }, asEls([gone, seen]));
    (vars(rt.log.batch[0]).onEnter as (els: Row[]) => void)([gone, seen]);
    expect(rt.log.to[0][0]).toEqual([seen]);
    expect(rt.log.set.at(-1)?.[0]).toEqual([gone]);
  });

  it('reduced motion sets the end state and creates no tween and no trigger', () => {
    const rt = runtime();
    const hidden = row(900);
    riseRows({ ...rt, reduced: true }, asEls([hidden]));
    expect(rt.log.to).toHaveLength(0);
    expect(rt.log.batch).toHaveLength(0);
    expect(rt.log.set).toHaveLength(1);
    expect(vars(rt.log.set[0])).toEqual({ clearProps: 'opacity,transform' });
  });

  it('focus on a hidden row shows it at once and the batch skips it later', () => {
    const rt = runtime();
    const [a, b] = [row(900), row(950)];
    riseRows({ ...rt, reduced: false }, asEls([a, b]));
    a.focus();
    expect(rt.log.kill).toEqual([a]);
    expect(rt.log.set.at(-1)?.[0]).toBe(a);
    expect(vars(rt.log.set.at(-1)!)).toEqual({
      clearProps: 'opacity,transform',
    });
    (vars(rt.log.batch[0]).onEnter as (els: Row[]) => void)([a, b]);
    expect(rt.log.to[0][0]).toEqual([b]);
  });

  it('the focus listener leaves once a row rose, so a later press is never cleared', () => {
    const rt = runtime();
    const [a, b] = [row(900), row(950)];
    riseRows({ ...rt, reduced: false }, asEls([a, b]));
    (vars(rt.log.batch[0]).onEnter as (els: Row[]) => void)([a, b]);
    expect(a.listeners.has('focusin')).toBe(false);
    expect(b.listeners.has('focusin')).toBe(false);
  });

  it('rows that already rose are skipped by a later setup (live motion switch, re-registered row)', () => {
    const rt = runtime();
    const [a, b] = [row(900), row(950)];
    riseRows({ ...rt, reduced: false }, asEls([a, b]));
    (vars(rt.log.batch[0]).onEnter as (els: Row[]) => void)([a]);
    const again = runtime();
    riseRows({ ...again, reduced: false }, asEls([a, b]));
    expect(again.log.set[0][0]).toEqual([b]);
    expect(again.log.batch[0][0]).toEqual([b]);
  });

  describe('window grows taller (#148)', () => {
    const grow = (_rows: Row[], to: number) => {
      vi.stubGlobal('innerHeight', to);
      resize.forEach((fn) => fn({}));
    };

    it('rows that are in view after a resize rise together, and the batch skips them later', () => {
      const rt = runtime();
      const [a, b, far] = [row(900), row(1500), row(3000)];
      riseRows({ ...rt, reduced: false }, asEls([a, b, far]));
      docHeight = 2000;
      grow([a, b, far], 2000);
      expect(rt.log.to).toHaveLength(1);
      expect(rt.log.to[0][0]).toEqual([a, b]);
      expect(vars(rt.log.to[0]).delay).toBeUndefined();
      (vars(rt.log.batch[0]).onEnter as (els: Row[]) => void)([a, b, far]);
      expect(rt.log.to).toHaveLength(2);
      expect(rt.log.to[1][0]).toEqual([far]);
    });

    it('the same check runs on a ScrollTrigger refresh', () => {
      const rt = runtime();
      const hidden = row(900);
      riseRows({ ...rt, reduced: false }, asEls([hidden]));
      vi.stubGlobal('innerHeight', 1600);
      rt.refresh.forEach((fn) => fn({}));
      expect(rt.log.to[0][0]).toEqual([hidden]);
    });

    it('a row inside the 48px margin rises only when the page cannot scroll to it', () => {
      const rt = runtime();
      const edge = row(1980);
      riseRows({ ...rt, reduced: false }, asEls([edge]));
      docHeight = 3000;
      grow([edge], 2000);
      expect(rt.log.to).toHaveLength(0);
      docHeight = 2000;
      grow([edge], 2000);
      expect(rt.log.to[0][0]).toEqual([edge]);
    });

    it('cleanup removes the resize and refresh listeners', () => {
      const rt = runtime();
      const cleanup = riseRows({ ...rt, reduced: false }, asEls([row(900)]));
      expect(resize).toHaveLength(1);
      expect(rt.refresh).toHaveLength(1);
      cleanup?.();
      expect(resize).toHaveLength(0);
      expect(rt.refresh).toHaveLength(0);
    });
  });

  it('cleanup removes the focus listeners', () => {
    const rt = runtime();
    const hidden = row(900);
    const cleanup = riseRows({ ...rt, reduced: false }, asEls([hidden]));
    expect(hidden.listeners.has('focusin')).toBe(true);
    cleanup?.();
    expect(hidden.listeners.has('focusin')).toBe(false);
  });

  it('rows mounted together share one motion setup; it stops when the last one leaves', async () => {
    const [a, b] = [row(900) as unknown as HTMLElement, row(950) as unknown as HTMLElement];
    const offA = registerRise(a);
    const offB = registerRise(b);
    await Promise.resolve();
    expect(whenScrollMotion).toHaveBeenCalledTimes(1);
    offA();
    expect(disposers[0]).not.toHaveBeenCalled();
    offB();
    expect(disposers[0]).toHaveBeenCalledTimes(1);
  });

  it('a row that unmounts before the flush never starts a setup', async () => {
    registerRise(row(900) as unknown as HTMLElement)();
    await Promise.resolve();
    expect(whenScrollMotion).not.toHaveBeenCalled();
  });

  it('uses ScrollTrigger only: no static gsap import, no useInView, no scroll listener', () => {
    expect(source).not.toMatch(/from ['"]gsap/);
    expect(source).not.toMatch(/useInView|IntersectionObserver/);
    expect(source).not.toMatch(/addEventListener\(\s*['"]scroll/);
    expect(source).toMatch(/whenScrollMotion/);
    expect(source).toMatch(/ScrollTrigger\.batch/);
  });
});
