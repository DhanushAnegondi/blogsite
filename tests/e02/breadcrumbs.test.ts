import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Breadcrumbs, splitMiddle } from '../../src/components/vendor/nexvyn/breadcrumbs';

// The reusable trail (E04-REQ-09). The article's own trail left with #251; the series page keeps this component.

const anchors = (markup: string) => [...markup.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]);

describe('Breadcrumbs component (reusable trail, E04-REQ-09)', () => {
  it('takes any trail: two crumbs make the last one current', () => {
    const markup = renderToStaticMarkup(
      createElement(Breadcrumbs, { items: [{ label: 'Home', href: '/' }, { label: 'Pipelines', href: '/series/pipelines' }] }),
    );
    expect(markup.match(/<li\b/g)).toHaveLength(2);
    expect(anchors(markup).filter((a) => a.includes('aria-current="page"'))).toHaveLength(1);
  });

  it('renders no list item between crumbs (separators live inside the item, hidden)', () => {
    const markup = renderToStaticMarkup(
      createElement(Breadcrumbs, { items: [{ label: 'Home', href: '/' }, { label: 'Pipelines', href: '/series/pipelines' }] }),
    );
    expect(markup.match(/role="presentation"/g)).toBeNull();
  });
});

describe('splitMiddle', () => {
  it('keeps a short label whole', () => {
    expect(splitMiddle('Short title')).toEqual({ head: 'Short title', tail: '' });
  });

  it('keeps head + tail equal to the label, with the tail on a word start', () => {
    const label = 'Moving trades from a vendor feed to a lake and back again';
    const { head, tail } = splitMiddle(label);
    expect(head + tail).toBe(label);
    expect(tail.length).toBeGreaterThan(0);
    expect(tail.length).toBeLessThanOrEqual(16);
    expect(tail.startsWith(' ')).toBe(true);
  });

  it('cuts a single long word at a fixed tail', () => {
    const label = 'Supercalifragilisticexpialidocious';
    const { head, tail } = splitMiddle(label);
    expect(head + tail).toBe(label);
    expect(tail.length).toBeGreaterThan(0);
    expect(tail).toBe(label.slice(-tail.length));
  });

  it('does not leave a one- or two-letter tail after a late space', () => {
    const label = `${'x'.repeat(30)} ab`;
    const { head, tail } = splitMiddle(label);
    expect(head + tail).toBe(label);
    expect(tail).toBe('xxxxx ab');
  });

  it('survives an empty label', () => {
    expect(splitMiddle('')).toEqual({ head: '', tail: '' });
  });
});

describe('vendor file hygiene', () => {
  const src = readFileSync(new URL('../../src/components/vendor/nexvyn/breadcrumbs.tsx', import.meta.url), 'utf8');

  it('keeps the licence header on line 1 and says it was modified', () => {
    const first = src.split('\n')[0];
    expect(first).toContain('https://ui.nexvyn.dev/r/breadcrumbs.json');
    expect(first).toMatch(/free for personal and commercial use/);
    expect(first).toContain('Installed: 2026-12-06');
    expect(first).toContain('modified 2026-12-06');
  });

  it('does not bring back the demo hover sound or its accent ring', () => {
    expect(src).not.toMatch(/playHoverSound|\.\/sound/);
    expect(src).not.toMatch(/color-accent/);
  });
});
