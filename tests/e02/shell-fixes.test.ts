import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import IndexList from '../../src/components/shell/index-list';
import type { IndexRowData } from '../../src/components/shell/index-row';

// Bug batch #184 #185 #186 #187: the markup-level halves. The measured halves (28px and 37px pitch, 16px sub-line,
// the error column, the 768px switch) are in tests/e2e/e02-shell-fixes.sh.
const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const row: IndexRowData = { slug: 'a', href: '/writing/a', title: 'A title', sticker: 'hello', year: '2026', date: '2026-11-10', dateLabel: 'Nov 10' };
const hasBare = (classes: string, token: string) => classes.split(' ').includes(token);

describe('#184 desktop pitch is the reference pitch, phones keep 44px', () => {
  const html = renderToStaticMarkup(createElement(IndexList, { rows: [row] }));
  const rowClasses = html.match(/<a[^>]*data-index-row[^>]*class="([^"]*)"/)?.[1] ?? '';
  it('the index row is 44px tall only under 768px; from 768 its height is the 21px line plus 8px each side', () => {
    expect(hasBare(rowClasses, 'min-h-11')).toBe(false);
    expect(rowClasses).toContain('max-md:min-h-11');
    expect(hasBare(rowClasses, 'py-2')).toBe(true);
  });
  it('the rail link is 44px tall only under 768px (the menu sheet reuses it); from 768 it is 28px', () => {
    const nav = read('src/components/shell/nav.tsx');
    expect(hasBare(nav.match(/className="([^"]*isolate[^"]*)"/)?.[1] ?? '', 'min-h-11')).toBe(false);
    expect(nav).toContain('max-md:min-h-11');
    expect(nav).toMatch(/\bmd:py-\[3\.5px\]/);
  });
});

describe('#185 the phone sub-line steps up to 16px / 25.6px', () => {
  it('has its own token, used by the index head under 768px', () => {
    const css = read('app/globals.css');
    expect(css).toMatch(/--text-label-phone:\s*16px/);
    expect(css).toMatch(/--text-label-phone--line-height:\s*25\.6px/);
    expect(css).toMatch(/--text-label-phone--letter-spacing:\s*-0\.006em/);
    expect(read('app/page.tsx')).toMatch(/<p className="[^"]*text-label-phone [^"]*md:text-label/);
  });
});

describe('#186 /design', () => {
  it('does not claim one size band without saying where it holds, and does not call the 44px rows a break from the reference', async () => {
    vi.doMock('../../src/components/art/image-trail-mount', () => ({ default: () => createElement('i') }));
    const { default: Design } = await import('../../app/design/page');
    const html = renderToStaticMarkup(createElement(Design));
    const h1 = html.match(/<h1[^>]*>(.*?)<\/h1>/)?.[1] ?? '';
    expect(h1).toContain('laptop');
    expect(html).not.toMatch(/its menu rows are 28px apart and mine are 44px/);
    vi.doUnmock('../../src/components/art/image-trail-mount');
  });
  it('is linked from About, so a reader can find it', () => {
    expect(read('content/about.mdx')).toContain('](/design)');
  });
});

describe('#187 the error page and the 768px switch', () => {
  it('app/error.tsx sets no padding, width or centring of its own: the shell owns the column', () => {
    const main = read('app/error.tsx').match(/<main[^>]*className="([^"]*)"/)?.[1] ?? '';
    expect(main).not.toMatch(/\b(?:md:)?p[xy]?-\d|max-w-|mx-auto/);
  });
  it('rail, top bar, shell grid and the top bar width listener all switch at 768px (md), none at lg', () => {
    for (const f of ['rail', 'top-bar', 'shell']) expect(read(`src/components/shell/${f}.tsx`), f).not.toMatch(/\blg:|max-lg:/);
    expect(read('src/components/shell/top-bar.tsx')).toContain("matchMedia('(min-width: 768px)')");
  });
});

describe('#191 first-load JS of / (the root not-found rides in every route)', () => {
  it('the 404 card imports the QSL art by dynamic import(), never statically: 12 KB gzip it would add to every page', () => {
    const card = read('app/not-found-card.tsx');
    expect(card).not.toMatch(/^import[^;]*from\s+'[^']*art\/qsl\//m);
    expect(card).toMatch(/dynamic\(\(\)\s*=>\s*import\('[^']*art\/qsl\/qsl-card'\)\)/);
  });
  it('the dynamic import sits in the client card: a dynamic() in the server not-found.tsx preloads the chunk on every page (measured 171 KB)', () => {
    expect(read('app/not-found.tsx')).not.toMatch(/next\/dynamic/);
  });
});
