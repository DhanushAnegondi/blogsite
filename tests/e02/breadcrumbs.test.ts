import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import ArticleCrumbs from '../../src/components/article/breadcrumbs';
import { Breadcrumbs, splitMiddle } from '../../src/components/vendor/nexvyn/breadcrumbs';

// E02 #2 (E02-REQ-15): Home / {Series} / {Article} as three working links, the last one `aria-current="page"`.
// The real layout checks (44px, truncation at 375, focus ring) are in tests/e2e/e02-breadcrumbs.sh.

const series = { slug: 'pipelines', title: 'Pipelines' };
const article = { slug: 'first-post', title: 'Moving trades from a vendor feed to a lake' };
const html = () => renderToStaticMarkup(createElement(ArticleCrumbs, { series, article }));
const anchors = (markup: string) => [...markup.matchAll(/<a\b[^>]*>/g)].map((m) => m[0]);

describe('article breadcrumbs (E02-REQ-15)', () => {
  it('renders Home, the series and the article as three links to their routes', () => {
    const hrefs = anchors(html()).map((a) => /href="([^"]*)"/.exec(a)?.[1]);
    expect(hrefs).toEqual(['/', '/series/pipelines', '/writing/first-post']);
  });

  it('is a breadcrumb landmark with an ordered list of three items', () => {
    const markup = html();
    expect(markup).toMatch(/^<nav[^>]*aria-label="Breadcrumb"/);
    expect(markup.match(/<ol\b/g)).toHaveLength(1);
    expect(markup.match(/<li\b/g)).toHaveLength(3);
  });

  it('marks only the last crumb aria-current="page"', () => {
    const current = anchors(html()).filter((a) => a.includes('aria-current="page"'));
    expect(current).toHaveLength(1);
    expect(current[0]).toContain('href="/writing/first-post"');
  });

  it('gives every link a 44px minimum hit area', () => {
    for (const a of anchors(html())) {
      expect(a).toMatch(/\bmin-h-11\b/);
      expect(a).toMatch(/\bmin-w-11\b/);
    }
  });

  it('reads the full article title once, for assistive tech, even when the sight copy is split', () => {
    const markup = html();
    const sr = [...markup.matchAll(/<span class="sr-only">([^<]*)<\/span>/g)].map((m) => m[1]);
    expect(sr).toContain(article.title);
    // The split copy is hidden from the accessibility tree so the title is not read twice.
    expect(markup).toMatch(/aria-hidden="true"/);
  });

  it('escapes markup in a title', () => {
    const markup = renderToStaticMarkup(
      createElement(ArticleCrumbs, { series: { slug: 's', title: 'A <b>&</b> B' }, article: { slug: 'a', title: '<script>x</script>' } }),
    );
    expect(markup).not.toContain('<script>');
    expect(markup).not.toContain('<b>');
  });
});

describe('Breadcrumbs component (reusable trail, E04-REQ-09)', () => {
  it('takes any trail: two crumbs make the last one current', () => {
    const markup = renderToStaticMarkup(
      createElement(Breadcrumbs, { items: [{ label: 'Home', href: '/' }, { label: 'Pipelines', href: '/series/pipelines' }] }),
    );
    expect(markup.match(/<li\b/g)).toHaveLength(2);
    expect(anchors(markup).filter((a) => a.includes('aria-current="page"'))).toHaveLength(1);
  });

  it('renders no list item between crumbs (separators live inside the item, hidden)', () => {
    expect(html().match(/role="presentation"/g)).toBeNull();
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
