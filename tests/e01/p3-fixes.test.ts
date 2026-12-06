import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import IndexList from '../../src/components/shell/index-list';
import type { IndexRowData } from '../../src/components/shell/index-row';
import PreviewPane from '../../src/components/shell/preview-pane';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const walk = (dir: string): string[] =>
  readdirSync(path.join(root, dir)).flatMap((n) => {
    const rel = `${dir}/${n}`;
    return statSync(path.join(root, rel)).isDirectory() ? walk(rel) : [rel];
  });

const longSeries: IndexRowData = {
  slug: 'a',
  href: '/writing/a',
  title: 'A title',
  series: 'System Design DE',
  seriesSlug: 'system-design-de',
  summary: 'Summary.',
  sticker: 'hello',
  showSeries: true,
  initial: 'A',
  date: '2026-11-01',
  dateLabel: '1 Nov 2026',
};

describe('#131 type weights stay 400/500 (design.md Base system)', () => {
  it('the title role token is weight 500', () => {
    expect(read('app/globals.css')).toMatch(/--text-title--font-weight:\s*500;/);
  });
  it('no chrome file asks for weight 600/700 or semibold/bold', () => {
    // #46 vendor files installed verbatim; the restyle story drops the bold weights and removes its entry.
    const unrestyledVendor = ['src/components/vendor/smoothui/folder-reveal.tsx', 'src/components/vendor/vengenceui/cursor-card.tsx'];
    const offenders = [...walk('app'), ...walk('src')]
      .filter((f) => /\.(tsx?|css)$/.test(f))
      .filter((f) => !unrestyledVendor.includes(f))
      .filter((f) => /font-(semibold|bold|extrabold|black)|font-weight:\s*[6-9]00|--[a-z-]*font-weight:\s*[6-9]00/.test(read(f)));
    expect(offenders).toEqual([]);
  });
});

describe('#138 index series label (E01-REQ-9)', () => {
  const html = renderToStaticMarkup(createElement(IndexList, { rows: [longSeries] }));
  const label = html.match(/<span[^>]*data-series-label[^>]*>/)![0];
  it('exposes the full series name as a title and clips nothing with an ellipsis', () => {
    expect(label).toContain('title="System Design DE"');
    expect(label).not.toMatch(/\btruncate\b/);
  });
  it('wraps inside the 44px row: two lines at most, long words break', () => {
    expect(label).toMatch(/\bline-clamp-2\b/);
    expect(label).toMatch(/\bbreak-words\b/);
  });
  it('a row that starts no run carries no label and no title', () => {
    const none = renderToStaticMarkup(createElement(IndexList, { rows: [{ ...longSeries, showSeries: false }] }));
    expect(none).not.toContain('title="System Design DE"');
  });
});

describe('#144 preview pane series link is a 44px target (Fitts)', () => {
  const html = renderToStaticMarkup(createElement(PreviewPane, { row: longSeries, lit: false }));
  const link = html.match(/<a[^>]*href="\/series\/system-design-de"[^>]*>/)![0];
  it('is 44px tall and takes no extra line height (negative block margin)', () => {
    expect(link).toMatch(/\bh-11\b/);
    expect(link).toMatch(/(^|\s)-my-3\.5(\s|")/);
  });
  it('is positioned, so the later title and date paint and hit-test below its negative-margin box (#157)', () => {
    expect(link).toMatch(/(^|[\s"])relative(\s|")/);
  });
  it('keeps the title weight at the token (no font-semibold)', () => {
    expect(html).not.toContain('font-semibold');
  });
});

describe('#151 rail current-route bar and colour transition (E01-REQ-31)', () => {
  const nav = read('src/components/shell/nav.tsx');
  it('link colour and the bar opacity transition on the token duration and curve', () => {
    expect(nav).toMatch(/\btransition-colors\b/);
    expect(nav).toMatch(/\bbefore:transition-opacity\b/);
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

describe('#158 the series label column fits real series names on two lines', () => {
  const row = read('src/components/shell/index-row.tsx');
  const col = Number(row.match(/ grid-cols-\[(\d+)px_24px_/)?.[1]);
  it('is wide enough for "Data Engineering Pipelines" at 12px (at least 100px), and no wider than 120px', () => {
    expect(col).toBeGreaterThanOrEqual(100);
    expect(col).toBeLessThanOrEqual(120);
  });
  it('still clamps a very long name at two lines, with the full name in title', () => {
    const html = renderToStaticMarkup(
      createElement(IndexList, { rows: [{ ...longSeries, series: 'A synthetic series name of forty chars' }] }),
    );
    const label = html.match(/<span[^>]*data-series-label[^>]*>/)![0];
    expect(label).toContain('title="A synthetic series name of forty chars"');
    expect(label).toMatch(/\bline-clamp-2\b/);
  });
});

describe('#161 the "no horizontal scroll" e2e checks ignore the scrollbar gutter', () => {
  it.each(['tests/e2e/e01-index.sh', 'tests/e2e/e01-plate.sh'])('%s never compares scrollWidth with clientWidth for equality', (f) => {
    expect(read(f)).not.toMatch(/scrollWidth\s*===?\s*(document\.documentElement\.)?clientWidth/);
  });
});
