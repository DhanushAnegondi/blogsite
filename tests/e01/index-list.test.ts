import { mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getArticles, getSeries } from '../../src/content';
import IndexList from '../../src/components/shell/index-list';
import { buildIndexRows, formatDate } from '../../src/components/shell/index-row';

const fixtures = path.resolve(__dirname, '../fixtures/index-content');
const rows = () => buildIndexRows(getArticles(fixtures), getSeries(fixtures));

describe('buildIndexRows (E01-REQ-09, 27, 36)', () => {
  it('lists published Articles newest first and drops the draft', () => {
    expect(rows().map((r) => r.slug)).toEqual(['attention-revisited', 'batch-loads', 'idempotent-loads']);
  });

  it('prints the series label on the first row of a run only', () => {
    expect(rows().map((r) => r.showSeries)).toEqual([true, true, false]);
    expect(rows().map((r) => r.series)).toEqual(['Papers', 'Pipelines', 'Pipelines']);
  });

  it('shows the headline value and unit, or the date when there is none', () => {
    const [a, b, c] = rows();
    expect(a.count).toEqual({ value: '4,200', unit: 'rows/s' });
    expect(b.count).toEqual({ value: '4,200', unit: 'rows/s' });
    expect(c.count).toBeUndefined();
    expect(c.dateLabel).toBe('1 Nov 2026');
  });

  it('takes the initial from the title and links to the article', () => {
    const r = rows()[1];
    expect(r.initial).toBe('B');
    expect(r.href).toBe('/writing/batch-loads');
  });

  it('formats dates without a locale or time zone', () => {
    expect(formatDate('2026-12-31')).toBe('31 Dec 2026');
  });

  it('is empty for an empty content root; a missing root throws instead (#128)', () => {
    const none = mkdtempSync(path.join(tmpdir(), 'blogsite-index-empty-'));
    mkdirSync(path.join(none, 'writing'));
    mkdirSync(path.join(none, 'series'));
    try {
      expect(buildIndexRows(getArticles(none), getSeries(none))).toEqual([]);
    } finally {
      rmSync(none, { recursive: true, force: true });
    }
    const missing = path.resolve(__dirname, '../fixtures/does-not-exist');
    expect(() => getArticles(missing)).toThrow(/does not exist/);
  });
});

describe('IndexList markup (E01-REQ-28)', () => {
  const html = renderToStaticMarkup(createElement(IndexList, { rows: rows() }));

  it('renders one link per row with the count in the display font and the phone meta line', () => {
    expect(html.match(/data-index-row=/g)).toHaveLength(3);
    expect(html.match(/data-series-label/g)).toHaveLength(2);
    expect(html).toContain('href="/writing/attention-revisited"');
    expect(html).toContain('data-press');
    expect(html).toMatch(/font-display[^>]*>4,200<\/b>/);
    expect(html).toContain('Papers · 4,200 rows/s');
    expect(html).toContain('Pipelines · 1 Nov 2026');
  });

  it('hides the count and series column under 768px and grows the row', () => {
    expect(html).toContain('max-md:hidden');
    expect(html).toContain('max-md:min-h-16');
  });

  it('shows an empty state, not a crash, with no rows', () => {
    const empty = renderToStaticMarkup(createElement(IndexList, { rows: [] }));
    expect(empty).toContain('data-index-empty');
    expect(empty).not.toContain('data-index-row');
  });
});
