import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getArticles, type Article } from '../../src/content';
import IndexList from '../../src/components/shell/index-list';
import { buildIndexRows, formatDate } from '../../src/components/shell/index-row';

const fixtures = path.resolve(__dirname, '../fixtures/index-content');
const rows = () => buildIndexRows(getArticles(fixtures));

describe('buildIndexRows (E01-REQ-09, 27, 36; #177 one-line rows)', () => {
  it('lists published Articles newest first and drops the draft', () => {
    expect(rows().map((r) => r.slug)).toEqual(['attention-revisited', 'batch-loads', 'idempotent-loads']);
  });

  it('prints the year on the first row of each year only (the 64px year column)', () => {
    expect(rows().map((r) => r.year)).toEqual(['2026', null, null]);
    const at = (slug: string, date: string) => ({ ...getArticles(fixtures)[0], slug, date }) as Article;
    const mixed = buildIndexRows([at('a', '2026-01-03'), at('b', '2025-12-30'), at('c', '2025-02-01'), at('d', '2024-05-05')]);
    expect(mixed.map((r) => r.year)).toEqual(['2026', '2025', null, '2024']);
  });

  it('keeps no headline count, series label or letter initial in the row (#177: the fact belongs to the dek)', () => {
    const r = rows()[1] as Record<string, unknown>;
    for (const gone of ['count', 'initial', 'showSeries']) expect(r, gone).not.toHaveProperty(gone);
  });

  it('dates rows as "Mon D" (the year sits in the left column) and links to the article', () => {
    const [a, b, c] = rows();
    expect([a.dateLabel, b.dateLabel, c.dateLabel]).toEqual(['Nov 20', 'Nov 10', 'Nov 1']);
    expect(b.href).toBe('/writing/batch-loads');
    expect(b.sticker).toBe('hello');
  });

  it('formats dates without a locale or time zone', () => {
    expect(formatDate('2026-12-31')).toBe('Dec 31');
    expect(formatDate('2026-01-05')).toBe('Jan 5');
  });

  it('is empty for an empty content root; a missing root throws instead (#128)', () => {
    const none = mkdtempSync(path.join(tmpdir(), 'blogsite-index-empty-'));
    mkdirSync(path.join(none, 'writing'));
    mkdirSync(path.join(none, 'series'));
    try {
      expect(buildIndexRows(getArticles(none))).toEqual([]);
    } finally {
      rmSync(none, { recursive: true, force: true });
    }
    const missing = path.resolve(__dirname, '../fixtures/does-not-exist');
    expect(() => getArticles(missing)).toThrow(/does not exist/);
  });
});

describe('IndexList markup (E01-REQ-28, #177)', () => {
  const html = renderToStaticMarkup(createElement(IndexList, { rows: rows() }));

  it('renders one link per row: year, 14px sticker glyph, title, date; no display font, no count', () => {
    expect(html.match(/data-index-row=/g)).toHaveLength(3);
    expect(html.match(/data-index-year/g)).toHaveLength(1);
    expect(html).toContain('href="/writing/attention-revisited"');
    expect(html).toContain('data-press');
    expect(html).toMatch(/<img[^>]*src="\/stickers\/hello-56@1x\.webp"[^>]*width="14"[^>]*height="14"/);
    expect(html).not.toMatch(/font-display|data-series-label|4,200/);
    expect(html).toContain('>Nov 10</time>');
  });

  it('carries each article title as data-route-title, for the route loader line (#174)', () => {
    const all = rows();
    expect(all.length).toBeGreaterThanOrEqual(3);
    for (const r of all) expect(html, r.slug).toContain(`data-index-row="${r.slug}" data-route-title="${r.title}"`);
    expect(html.match(/data-route-title=/g)).toHaveLength(all.length);
  });

  it('is a 64px year column with 37px rows from 768, 44px rows under it, and the 16px phone title under 768px', () => {
    expect(html).toContain('grid-cols-[64px_14px_minmax(0,1fr)_auto]');
    expect(html).toContain('max-md:min-h-11');
    expect(html).toContain('max-md:text-row-phone');
    // Under 768px the year becomes a 16px/600 heading line above its first row (sourcetms.com at 375).
    expect(html).toMatch(/data-index-year="2026" class="[^"]*max-md:col-span-full[^"]*max-md:text-h2/);
    expect(html.match(/<span class="[^"]*max-md:hidden"><\/span>/g)).toHaveLength(2);
  });

  it('shows an empty state, not a crash, with no rows', () => {
    const empty = renderToStaticMarkup(createElement(IndexList, { rows: [] }));
    expect(empty).toContain('data-index-empty');
    expect(empty).not.toContain('data-index-row');
  });
});
