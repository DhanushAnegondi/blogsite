import { describe, expect, it } from 'vitest';
import {
  CAP_MS,
  deadline,
  EXIT_MS,
  GATE_MS,
  HOLD_MS,
  IDLE,
  linkTitle,
  type LoaderState,
  navTarget,
  type NavClick,
  pileFor,
  routeTitle,
  step,
} from '../../src/components/art/loader/timing';

// Drives the reducer like the component does: events in time order, a tick at every deadline in between.
function run(events: Array<['start' | 'ready', number]>, until: number, exitMs = EXIT_MS) {
  let s: LoaderState = IDLE;
  const trace: Array<[number, string]> = [];
  const push = (at: number) => {
    if (trace.at(-1)?.[1] !== s.phase) trace.push([at, s.phase]);
  };
  const tickTo = (to: number) => {
    for (let d = deadline(s); d !== null && d <= to; d = deadline(s)) {
      s = step(s, { type: 'tick', at: d }, exitMs);
      push(d);
    }
  };
  for (const [type, at] of events) {
    tickTo(at);
    s = step(s, { type, at }, exitMs);
    push(at);
  }
  tickTo(until);
  return trace;
}

describe('route loader timing (#38)', () => {
  it('uses the 300ms gate and the site durations', () => {
    expect([GATE_MS, HOLD_MS, EXIT_MS, CAP_MS]).toEqual([300, 180, 150, 10_000]);
  });

  it('E05-REQ-05: a navigation ready under 300ms never shows the loader', () => {
    expect(run([['start', 0], ['ready', 120]], 2000)).toEqual([[0, 'waiting'], [120, 'idle']]);
    expect(run([['start', 0], ['ready', 299]], 2000).map(([, p]) => p)).not.toContain('shown');
  });

  it('E05-REQ-05: a slow navigation shows the loader at 300ms', () => {
    expect(run([['start', 0]], 299)).toEqual([[0, 'waiting']]);
    expect(run([['start', 0]], 300)).toEqual([[0, 'waiting'], [300, 'shown']]);
  });

  it('E05-REQ-15: ready at 320ms holds until 480ms (180ms after show), then exits in 150ms', () => {
    expect(run([['start', 0], ['ready', 320]], 2000)).toEqual([
      [0, 'waiting'],
      [300, 'shown'],
      [480, 'exiting'],
      [630, 'idle'],
    ]);
  });

  it('E05-REQ-15: ready long after the hold exits at once', () => {
    expect(run([['start', 0], ['ready', 1000]], 2000)).toEqual([
      [0, 'waiting'],
      [300, 'shown'],
      [1000, 'exiting'],
      [1150, 'idle'],
    ]);
  });

  it('a second click while waiting keeps the first start time', () => {
    expect(run([['start', 0], ['start', 200], ['ready', 450]], 2000)).toEqual([
      [0, 'waiting'],
      [300, 'shown'],
      [480, 'exiting'],
      [630, 'idle'],
    ]);
  });

  it('a click while shown drops the pending ready: it waits for the new route', () => {
    // ready at 320 (first route), click at 400 before the hold ends, second route ready at 900.
    expect(run([['start', 0], ['ready', 320], ['start', 400], ['ready', 900]], 2000)).toEqual([
      [0, 'waiting'],
      [300, 'shown'],
      [900, 'exiting'],
      [1050, 'idle'],
    ]);
  });

  it('a click during the exit runs a fresh gate after the exit', () => {
    expect(run([['start', 0], ['ready', 1000], ['start', 1100]], 3000)).toEqual([
      [0, 'waiting'],
      [300, 'shown'],
      [1000, 'exiting'],
      [1150, 'waiting'],
      [1400, 'shown'],
    ]);
    // The queued route arrives during the exit: no second loader.
    expect(run([['start', 0], ['ready', 1000], ['start', 1050], ['ready', 1100]], 3000)).toEqual([
      [0, 'waiting'],
      [300, 'shown'],
      [1000, 'exiting'],
      [1150, 'idle'],
    ]);
  });

  it('a lost navigation is capped at 10s, never a stuck loader', () => {
    expect(run([['start', 0]], 20_000)).toEqual([
      [0, 'waiting'],
      [300, 'shown'],
      [10_000, 'exiting'],
      [10_150, 'idle'],
    ]);
  });

  it('E05-REQ-19: reduced motion hides at the hold end with no exit phase', () => {
    expect(run([['start', 0], ['ready', 320]], 2000, 0)).toEqual([
      [0, 'waiting'],
      [300, 'shown'],
      [480, 'idle'],
    ]);
  });

  it('ready or tick while idle stays idle', () => {
    expect(step(IDLE, { type: 'ready', at: 5 })).toBe(IDLE);
    expect(step(IDLE, { type: 'tick', at: 5 })).toBe(IDLE);
    expect(deadline(IDLE)).toBeNull();
  });
});

describe('which clicks are navigations', () => {
  const base: NavClick = {
    href: 'http://localhost:3101/about',
    button: 0,
    modified: false,
    target: '',
    download: false,
    origin: 'http://localhost:3101',
    pathname: '/',
  };

  it('a plain same-origin click to another path is one', () => {
    expect(navTarget(base)).toBe('/about');
    expect(navTarget({ ...base, target: '_self' })).toBe('/about');
    expect(navTarget({ ...base, href: 'http://localhost:3101/writing/a-b?x=1#h' })).toBe('/writing/a-b');
    expect(navTarget({ ...base, href: 'http://localhost:3101/writing/python-3.12' })).toBe('/writing/python-3.12');
  });

  it.each([
    ['middle button', { button: 1 }],
    ['modifier key', { modified: true }],
    ['new tab', { target: '_blank' }],
    ['download', { download: true }],
    ['other origin', { href: 'https://example.com/about' }],
    ['same path, hash only', { href: 'http://localhost:3101/#main' }],
    ['same path, other search', { href: 'http://localhost:3101/?q=1' }],
    ['a file', { href: 'http://localhost:3101/feed.xml' }],
    ['an image', { href: 'http://localhost:3101/covers/a@2x.webp' }],
    ['not http', { href: 'mailto:a@b.c' }],
  ])('%s is not', (_, patch) => {
    expect(navTarget({ ...base, ...patch })).toBeNull();
  });
});

describe('route title', () => {
  it('prefers a one-line link label', () => {
    expect(routeTitle('/about', '  About ')).toBe('About');
    expect(routeTitle('/series/dma', 'Data modeling atlas')).toBe('Data modeling atlas');
  });

  it('falls back to the path when the label is empty, multi-line or long', () => {
    expect(routeTitle('/', '')).toBe('Writing');
    expect(routeTitle('/', 'dhanush')).toBe('Writing');
    expect(routeTitle('/', undefined)).toBe('Writing');
    expect(routeTitle('/writing/idempotent-loads', 'Data Eng\nIdempotent loads\n12 runs')).toBe('Idempotent loads');
    expect(routeTitle('/writing/x_y', 'a'.repeat(61))).toBe('X y');
    expect(routeTitle('/series/caf%C3%A9-notes', null)).toBe('Café notes');
  });
});

describe('link title (#174)', () => {
  const link = (attrs: Record<string, string>, innerText = '') => ({ getAttribute: (name: string) => attrs[name] ?? null, innerText });
  const ROW_TEXT = '2026\nIdempotent loads\nNov 1'; // an index row's visible text: year, title, date on three lines

  it('takes data-route-title as the exact title, punctuation and length kept', () => {
    const title = "Idempotent loads: why a retry (and a re-run) shouldn't double-count?"; // 68 characters, over the 60-character label cap
    expect(title.length).toBeGreaterThan(60);
    expect(linkTitle('/writing/idempotent-loads', link({ 'data-route-title': title }, ROW_TEXT))).toBe(title);
    expect(linkTitle('/writing/idempotent-loads', link({ 'data-route-title': '  Idempotent loads  ' }, ROW_TEXT))).toBe('Idempotent loads');
  });

  it('without it, uses the aria-label, then the visible text, then the path', () => {
    expect(linkTitle('/about', link({ 'aria-label': 'About me' }, 'About'))).toBe('About me');
    expect(linkTitle('/about', link({}, 'About'))).toBe('About');
    expect(linkTitle('/writing/idempotent-loads', link({}, ROW_TEXT))).toBe('Idempotent loads'); // three lines: the slug
    expect(linkTitle('/writing/idempotent-loads', link({ 'data-route-title': '  ' }, ROW_TEXT))).toBe('Idempotent loads'); // blank
  });

  it('keeps "/" as Writing, whatever the link carries', () => {
    expect(linkTitle('/', link({ 'data-route-title': 'Anything' }, 'dhanush'))).toBe('Writing');
  });
});

describe('pile order', () => {
  it('deals 3 stickers from a fixed order, moving on 3 per showing and wrapping', () => {
    expect(pileFor(0)).toEqual(['hello', 'zoom', 'wow']);
    expect(pileFor(1)).toEqual(['nice', 'yay', 'bloom']);
    expect(pileFor(3)).toEqual(['click-go', 'hello', 'zoom']);
    expect(new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap(pileFor)).size).toBe(10);
  });
});
