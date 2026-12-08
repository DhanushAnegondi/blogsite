import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

// E02-REQ-08 (#119). The module is imported lazily so a missing export fails its own tests (RED), not the suite.
const load = () => import('../../src/components/article/progress-bar');
const SOURCE = readFileSync(path.resolve(__dirname, '../../src/components/article/progress-bar.tsx'), 'utf8');

/** A ScrollTrigger / gsap stand-in: records what the bar asks for and lets a test fire onUpdate. */
const fakeRuntime = (startProgress = 0) => {
  const configs: Array<Record<string, unknown> & { onUpdate?: (self: { progress: number }) => void }> = [];
  const trigger = { progress: startProgress, kill: vi.fn(), refresh: vi.fn() };
  const gsap = { set: vi.fn(), to: vi.fn(), fromTo: vi.fn(), timeline: vi.fn() };
  const ScrollTrigger = {
    create: vi.fn((config: (typeof configs)[number]) => {
      configs.push(config);
      return trigger;
    }),
  };
  return { gsap, ScrollTrigger, configs, trigger };
};
type Runtime = Parameters<Awaited<ReturnType<typeof load>>['followScroll']>[0];

/** A ResizeObserver that lets the test fire its callback. */
const stubResizeObserver = () => {
  const seen: { callback: () => void; observed: unknown[]; disconnect: ReturnType<typeof vi.fn> }[] = [];
  vi.stubGlobal(
    'ResizeObserver',
    class {
      entry = { callback: () => {}, observed: [] as unknown[], disconnect: vi.fn() };
      constructor(callback: () => void) {
        this.entry.callback = callback;
        seen.push(this.entry);
      }
      observe(el: unknown) {
        this.entry.observed.push(el);
      }
      disconnect() {
        this.entry.disconnect();
      }
    },
  );
  return seen;
};

const fill = {} as HTMLElement;
const body = {} as HTMLElement;

describe('progress bar server markup', () => {
  it('is one fixed, decorative 3.5px element at the top whose fill starts at scaleX(0) from the left', async () => {
    const { default: ProgressBar } = await load();
    const html = renderToStaticMarkup(createElement(ProgressBar, { target: '[data-article-body]' }));
    expect(html).toContain('data-progress-bar');
    expect(html).toMatch(/class="[^"]*\bfixed\b[^"]*\btop-0\b/);
    expect(html).toMatch(/class="[^"]*\bh-\[3\.5px\]/);
    expect(html).toContain('aria-hidden="true"');
    expect(html).toMatch(/pointer-events-none/);
    expect(html).toMatch(/style="[^"]*transform:\s*scaleX\(0\)/);
    expect(html).toMatch(/origin-left/);
  });

  it('has exactly one fixed element and no width animation class', async () => {
    const { default: ProgressBar } = await load();
    const html = renderToStaticMarkup(createElement(ProgressBar, { target: '[data-article-body]' }));
    expect(html.match(/\bfixed\b/g)).toHaveLength(1);
    expect(html).not.toMatch(/transition-\[?width/);
  });
});

describe('followScroll', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('creates exactly one ScrollTrigger: trigger = article body, top top to bottom bottom, scrub true', async () => {
    const { followScroll } = await load();
    stubResizeObserver();
    const rt = fakeRuntime();
    followScroll(rt as unknown as Runtime, fill, body);
    expect(rt.ScrollTrigger.create).toHaveBeenCalledTimes(1);
    expect(rt.configs[0]).toMatchObject({ trigger: body, start: 'top top', end: 'bottom bottom', scrub: true });
  });

  it('writes the progress as scaleX by gsap.set, never a tween and never a width', async () => {
    const { followScroll } = await load();
    stubResizeObserver();
    const rt = fakeRuntime();
    followScroll(rt as unknown as Runtime, fill, body);
    for (const p of [0.25, 0.5, 0.75, 1]) rt.configs[0].onUpdate?.({ progress: p });
    const written = rt.gsap.set.mock.calls.filter(([el]) => el === fill).map(([, vars]) => vars);
    expect(written.slice(-4)).toEqual([{ scaleX: 0.25 }, { scaleX: 0.5 }, { scaleX: 0.75 }, { scaleX: 1 }]);
    for (const vars of written) expect(Object.keys(vars as object)).toEqual(['scaleX']);
    expect(rt.gsap.to).not.toHaveBeenCalled();
    expect(rt.gsap.fromTo).not.toHaveBeenCalled();
    expect(rt.gsap.timeline).not.toHaveBeenCalled();
  });

  it('starts from the live progress, so a restored scroll position shows at once', async () => {
    const { followScroll } = await load();
    stubResizeObserver();
    const rt = fakeRuntime(0.4);
    followScroll(rt as unknown as Runtime, fill, body);
    expect(rt.gsap.set).toHaveBeenCalledWith(fill, { scaleX: 0.4 });
  });

  it('refreshes its one trigger when the article body changes height, and stops watching on cleanup', async () => {
    const { followScroll } = await load();
    const observers = stubResizeObserver();
    const rt = fakeRuntime();
    const stop = followScroll(rt as unknown as Runtime, fill, body);
    expect(observers).toHaveLength(1);
    expect(observers[0].observed).toEqual([body]);
    observers[0].callback();
    expect(rt.trigger.refresh).toHaveBeenCalledTimes(1);
    stop();
    expect(observers[0].disconnect).toHaveBeenCalled();
  });

  it('kills the trigger on cleanup', async () => {
    const { followScroll } = await load();
    stubResizeObserver();
    const rt = fakeRuntime();
    followScroll(rt as unknown as Runtime, fill, body)();
    expect(rt.trigger.kill).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the bar or the article body is missing', async () => {
    const { followScroll } = await load();
    stubResizeObserver();
    const rt = fakeRuntime();
    expect(followScroll(rt as unknown as Runtime, null, body)).toBeTypeOf('function');
    expect(followScroll(rt as unknown as Runtime, fill, null)).toBeTypeOf('function');
    expect(rt.ScrollTrigger.create).not.toHaveBeenCalled();
  });
});

describe('progress bar source (AD-19 owner rules)', () => {
  it('uses whenScrollMotion, no window scroll listener, no Motion useScroll, no width writes', () => {
    expect(SOURCE).toContain('whenScrollMotion');
    expect(SOURCE).not.toMatch(/addEventListener\(\s*['"]scroll/);
    expect(SOURCE).not.toMatch(/useScroll|motion\/react|from 'motion'/);
    expect(SOURCE).not.toMatch(/\bwidth\s*:\s*[^,;]*progress/);
  });
});

describe('progress bar in print (#183)', () => {
  it('is hidden when the page prints, so no strip repeats at the top of every sheet', async () => {
    const { default: ProgressBar } = await load();
    const html = renderToStaticMarkup(createElement(ProgressBar, { target: '[data-article-body]' }));
    const classes = html.match(/^<div[^>]*class="([^"]*)"/)![1];
    const { generatedCss } = await import('./tailwind-css');
    expect(await generatedCss(classes)).toMatch(/@media print\s*\{[^}]*display:\s*none/);
  });
});
