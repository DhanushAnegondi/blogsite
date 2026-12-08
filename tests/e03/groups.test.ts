import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildSearchIndex } from '../../src/search/build-index';
import { LABEL, MAX_ROWS, ROW, capHeight, groups, isNoResult, loadIndex, parseIndex, statusText } from '../../src/search/groups';
import { rank } from '../../src/search/rank';

// The e2e fixture (tests/fixtures/search-content): 4 published Articles (newest first: watermarks-late-data, batch-loads,
// idempotent-loads, attention-revisited), 1 draft, 5 Series; `pipeline` matches 12 records.
const idx = buildSearchIndex(path.resolve(__dirname, '../fixtures/search-content'));
const titles = (gs: ReturnType<typeof groups>) => gs.map((g) => [g.label, g.items.map((i) => ('slug' in i ? `${i.kind}:${i.slug}${i.anchor ? `#${i.anchor}` : ''}` : i.title))]);

describe('groups', () => {
  it('an empty query lists the 3 newest Articles, the first 4 of 5 Series and Switch theme: 8 rows, labels in order', () => {
    const gs = groups(idx, '');
    expect(titles(gs)).toEqual([
      ['Articles', ['article:watermarks-late-data', 'article:batch-loads', 'article:idempotent-loads']],
      ['Series', ['series:atlas', 'series:papers', 'series:pipelines', 'series:streaming']],
      ['Actions', ['Switch theme']],
    ]);
    expect(gs.flatMap((g) => g.items)).toHaveLength(8);
  });

  it('`pipeline` gives 12 hits plus the action, and the cap is 8 rows plus the labels above row 8', () => {
    const gs = groups(idx, 'pipeline');
    expect(gs.map((g) => g.label)).toEqual(['Articles', 'Headings', 'Series', 'Actions']);
    expect(gs.flatMap((g) => g.items)).toHaveLength(13);
    // Articles holds rows 1-3, Headings rows 4-11: two labels sit above row 8.
    expect(gs[0].items).toHaveLength(3);
    expect(capHeight(gs)).toBe(8 * 44 + 28 * 2);
    expect([ROW, LABEL, MAX_ROWS]).toEqual([44, 28, 8]);
  });

  it('the empty-query cap counts all three labels (each group starts within the first 8 rows)', () => {
    expect(capHeight(groups(idx, ''))).toBe(8 * 44 + 28 * 3);
  });

  it('a heading hit sits in Headings, an article hit in Articles, and the rank order holds inside a group', () => {
    const gs = groups(idx, 'wtaermark');
    expect(titles(gs)).toEqual([
      ['Articles', ['article:watermarks-late-data']],
      ['Headings', ['heading:watermarks-late-data#watermark-strategy']],
      ['Actions', ['Switch theme']],
    ]);
    const ranked = rank(idx, 'pipeline').filter((h) => h.record.kind === 'heading').map((h) => h.record);
    expect(groups(idx, 'pipeline')[1].items).toEqual(ranked);
  });

  it('a nonsense query leaves only Actions and is a no-result', () => {
    expect(titles(groups(idx, 'zxqvjk'))).toEqual([['Actions', ['Switch theme']]]);
    expect(isNoResult('zxqvjk', rank(idx, 'zxqvjk'))).toBe(true);
  });

  it('blank, separator-only and one-letter queries are not no-results: they show the empty-query groups', () => {
    for (const q of ['  ', 'a-b', 'p']) {
      expect(isNoResult(q, rank(idx, q))).toBe(false);
      expect(groups(idx, q)).toEqual(groups(idx, ''));
    }
  });

  it('a query with hits is not a no-result', () => {
    expect(isNoResult('pipeline', rank(idx, 'pipeline'))).toBe(false);
  });
});

describe('statusText', () => {
  it('reads each state; the Actions row is not counted', () => {
    expect(statusText('loading', 'pipeline', [])).toBe('');
    expect(statusText('failed', 'pipeline', [])).toBe('Search did not load. Type to retry.');
    expect(statusText('ready', '', groups(idx, ''))).toBe('Recent articles and series');
    expect(statusText('ready', 'p', groups(idx, 'p'))).toBe('Recent articles and series');
    expect(statusText('ready', 'pipeline', groups(idx, 'pipeline'))).toBe('12 results');
    expect(statusText('ready', 'idempotent', groups(idx, 'idempotent'))).toBe('1 result');
    expect(statusText('ready', 'zxqvjk', groups(idx, 'zxqvjk'))).toBe('No results');
  });
});

describe('parseIndex', () => {
  it('throws on anything but a v1 index with a records array', () => {
    for (const bad of [{}, null, undefined, { v: 2, records: [] }, { v: 1, records: {} }, '[]']) expect(() => parseIndex(bad)).toThrow();
  });
  it('passes a valid index through', () => {
    expect(parseIndex({ v: 1, records: [] })).toEqual({ v: 1, records: [] });
    expect(parseIndex(JSON.parse(JSON.stringify(idx)))).toEqual(idx);
  });
});

describe('loadIndex', () => {
  afterEach(() => vi.unstubAllGlobals());
  const serve = (body: string, status = 200) => vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status })));

  it('fetches /search-index.json and returns the parsed index', async () => {
    serve(JSON.stringify(idx));
    await expect(loadIndex()).resolves.toEqual(idx);
    expect(fetch).toHaveBeenCalledWith('/search-index.json');
  });
  it('rejects on 404, 500, a body that is not JSON, and `{}`', async () => {
    for (const [body, status] of [['{"v":1,"records":[]}', 404], ['{"v":1,"records":[]}', 500], ['not json', 200], ['{}', 200]] as const) {
      serve(body, status);
      await expect(loadIndex()).rejects.toThrow();
    }
  });
});
