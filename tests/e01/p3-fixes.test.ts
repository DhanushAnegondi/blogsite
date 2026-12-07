import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import IndexList from '../../src/components/shell/index-list';
import type { IndexRowData } from '../../src/components/shell/index-row';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const walk = (dir: string): string[] =>
  readdirSync(path.join(root, dir)).flatMap((n) => {
    const rel = `${dir}/${n}`;
    return statSync(path.join(root, rel)).isDirectory() ? walk(rel) : [rel];
  });

const row: IndexRowData = {
  slug: 'a',
  href: '/writing/a',
  title: 'A title long enough to need the ellipsis at the column edge of the index',
  sticker: 'hello',
  year: '2026',
  date: '2026-11-01',
  dateLabel: 'Nov 1',
};

describe('#131 -> #177 type weights: 400/500 in chrome, 600 only for the article headings (sourcetms.md 7)', () => {
  const css = read('app/globals.css');
  it('the article h1 is weight 500; only h2, h3 and the phone h1 tokens carry 600', () => {
    expect(css).toMatch(/--text-h1--font-weight:\s*500;/);
    const six = [...css.matchAll(/--([a-z0-9-]+)--font-weight:\s*600;/g)].map((m) => m[1]).sort();
    expect(six).toEqual(['text-h1-phone', 'text-h2', 'text-h2-phone', 'text-h3', 'text-h3-phone']);
  });
  it('no component asks for 600+ itself (font-semibold/bold) and no token goes past 600', () => {
    // #46 vendor files installed verbatim; #57 and E04 restyle them and remove their entries.
    const unrestyledVendor = ['src/components/vendor/smoothui/folder-reveal.tsx', 'src/components/vendor/vengenceui/cursor-card.tsx'];
    const offenders = [...walk('app'), ...walk('src')]
      .filter((f) => /\.(tsx?|css)$/.test(f))
      .filter((f) => !unrestyledVendor.includes(f))
      .filter((f) => /font-(semibold|bold|extrabold|black)|font-weight:\s*[7-9]00|--[a-z-]*font-weight:\s*[7-9]00/.test(read(f)));
    expect(offenders).toEqual([]);
  });
});

describe('#138 -> #177 index rows carry no series label (the reference rows have none)', () => {
  const html = renderToStaticMarkup(createElement(IndexList, { rows: [row] }));
  it('prints no series label or title attribute, and the long title truncates on one line', () => {
    expect(html).not.toContain('data-series-label');
    expect(html).toMatch(/<span[^>]*\btruncate\b[^>]*>A title long enough/);
  });
});

describe('#144 -> #184 rail nav links are 44px targets only under 768px (the menu sheet); from 768 they are the 28px reference pitch', () => {
  const nav = read('src/components/shell/nav.tsx');
  it('each link is at least 44px tall under 768px', () => {
    expect(nav).toMatch(/max-md:min-h-11/);
  });
});

describe('#151 -> #177 rail current route and the dot plate fade (E01-REQ-31)', () => {
  const nav = read('src/components/shell/nav.tsx');
  it('link colour and the plate opacity transition on the token duration and curve; the left bar is gone', () => {
    expect(nav).toMatch(/\btransition-colors\b/);
    expect(nav).toMatch(/\bbefore:transition-opacity\b/);
    expect(nav).toMatch(/\bbefore:dot-plate\b/);
    expect(nav).not.toMatch(/before:w-0\.5|before:bg-gray-12/);
    // Tailwind reads the duration and curve from the theme defaults, which are the tokens.
    const css = read('app/globals.css');
    expect(css).toMatch(/--default-transition-duration:\s*var\(--dur-colour\)/);
    expect(css).toMatch(/--default-transition-timing-function:\s*var\(--ease\)/);
  });
});

describe('#140 harness routes read ENABLE_E2E_ROUTES per request', () => {
  const guarded = walk('app').filter((f) => f.endsWith('/page.tsx') && read(f).includes('ENABLE_E2E_ROUTES'));
  it('finds the harness pages', () => {
    expect(guarded.sort()).toEqual([
      'app/e2e-tooltip/page.tsx',
      'app/icons-lab/page.tsx',
      'app/lab/art/page.tsx',
      'app/lab/error/page.tsx',
      'app/lab/loader/[ms]/page.tsx',
      'app/lab/qsl/page.tsx',
      'app/lab/rise/page.tsx',
      'app/lab/theme/page.tsx',
    ]);
  });
  it.each(guarded)('%s is force-dynamic, so a production start reads the env', (f) => {
    expect(read(f)).toMatch(/export const dynamic = 'force-dynamic';/);
  });
  it('the shell renders every guarded route bare', () => {
    const list = read('src/components/shell/shell.tsx').match(/const HARNESS = \[([^\]]+)\]/)![1];
    const bare = [...list.matchAll(/'([^']+)'/g)].map((m) => m[1]);
    for (const f of guarded) {
      const route = '/' + f.replace(/^app\//, '').replace(/\/page\.tsx$/, '');
      expect(bare.some((p) => route === p || route.startsWith(`${p}/`)), route).toBe(true);
    }
  });
});

describe('#158 -> #177 the left column is the 64px year column', () => {
  const src = read('src/components/shell/index-row.tsx');
  it('is 64px, then a 14px glyph column', () => {
    expect(src).toMatch(/ grid-cols-\[64px_14px_/);
  });
});

describe('#161 the "no horizontal scroll" e2e checks ignore the scrollbar gutter', () => {
  it.each(['tests/e2e/e01-index.sh', 'tests/e2e/e01-plate.sh'])('%s never compares scrollWidth with clientWidth for equality', (f) => {
    expect(read(f)).not.toMatch(/scrollWidth\s*===?\s*(document\.documentElement\.)?clientWidth/);
  });
});
