import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Inspect } from '../../src/components/article/inspect';
import { Breadcrumbs } from '../../src/components/vendor/nexvyn/breadcrumbs';
import { scrollToId, setLenis } from '../../src/motion/scroll';

// Issue 215: Read more in a concept card must open the inspect block it points at (UJ-2 step 5), and the block must be addressable.

/** A closed <details> with a summary that records focus, and a target inside it or the block itself. */
const closedBlock = () => {
  const summary = { focus: vi.fn() };
  const block = { open: false, firstElementChild: summary, closest: (sel: string) => (sel === 'details' ? block : null), scrollIntoView: vi.fn() };
  return { block, summary };
};

afterEach(() => {
  setLenis(null);
  vi.unstubAllGlobals();
});

describe('scrollToId into a collapsed details (issue 215)', () => {
  it('opens the block the target is, then scrolls and puts focus on its summary without a second scroll', () => {
    const { block, summary } = closedBlock();
    vi.stubGlobal('document', { getElementById: () => block });
    vi.stubGlobal('location', { hash: '#gate-checks' });
    expect(scrollToId('gate-checks')).toBe(true);
    expect(block.open).toBe(true);
    expect(block.scrollIntoView).toHaveBeenCalledOnce();
    expect(summary.focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('opens the block that holds a target inside it and leaves focus alone', () => {
    const { block, summary } = closedBlock();
    const inner = { closest: (sel: string) => (sel === 'details' ? block : null), scrollIntoView: vi.fn() };
    vi.stubGlobal('document', { getElementById: () => inner });
    vi.stubGlobal('location', { hash: '#inner' });
    scrollToId('inner');
    expect(block.open).toBe(true);
    expect(summary.focus).not.toHaveBeenCalled();
  });

  it('a target outside any details scrolls as before', () => {
    const el = { closest: () => null, scrollIntoView: vi.fn() };
    vi.stubGlobal('document', { getElementById: () => el });
    vi.stubGlobal('location', { hash: '#plain' });
    expect(scrollToId('plain')).toBe(true);
    expect(el.scrollIntoView).toHaveBeenCalledOnce();
  });
});

describe('Inspect id (issue 215)', () => {
  it('puts the id on the details so a concept can point at it', () => {
    const html = renderToStaticMarkup(createElement(Inspect, { id: 'gate-checks', title: 'T' }, createElement('p', null, 'x')));
    expect(html).toMatch(/^<details[^>]*\sid="gate-checks"/);
  });
  it('renders no id attribute when none is given', () => {
    expect(renderToStaticMarkup(createElement(Inspect, { title: 'T' }, createElement('p', null, 'x')))).not.toMatch(/\sid=/);
  });
});

describe('crumb chevrons keep clear of the focus ring (issue 192)', () => {
  it('every chevron has at least 5px each side: the ring reaches 4px past the link box (2px outline + 2px offset)', () => {
    const html = renderToStaticMarkup(
      createElement(Breadcrumbs, { items: [{ label: 'Home', href: '/' }, { label: 'S', href: '/s' }, { label: 'A', href: '/a' }] }),
    );
    const chevrons = [...html.matchAll(/<svg\b[^>]*class="([^"]*)"/g)].map((m) => m[1]);
    expect(chevrons).toHaveLength(2);
    for (const c of chevrons) expect(c).toMatch(/\bmx-1\.5\b/);
  });
});
