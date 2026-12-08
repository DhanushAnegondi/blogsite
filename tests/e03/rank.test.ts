import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { contentRoot, getArticles } from '../../src/content/index';
import { buildSearchIndex } from '../../src/search/build-index';
import { editDistance } from '../../src/search/distance';
import { rank } from '../../src/search/rank';
import type { SearchIndex, SearchRecord } from '../../src/search/types';

const fixtures = path.resolve(__dirname, '../fixtures/index-content');

const article = (slug: string, title: string, text = '', summary?: string): SearchRecord => ({ kind: 'article', slug, title, summary, series: 'Pipelines', text });
const heading = (slug: string, title: string, text = ''): SearchRecord => ({ kind: 'heading', slug, anchor: title.toLowerCase().replace(/\W+/g, '-'), title, series: 'Pipelines', text });
const series = (slug: string, title: string, description = ''): SearchRecord => ({ kind: 'series', slug, title, summary: description, series: title, text: description });
const index = (...records: SearchRecord[]): SearchIndex => ({ v: 1, records });
const slugs = (hits: { record: SearchRecord }[]) => hits.map((h) => h.record.slug);

describe('distance', () => {
  it('counts one adjacent swap, one insert, one delete and one substitution as 1', () => {
    expect(editDistance('wtaermark', 'watermark')).toBe(1);
    expect(editDistance('watermarks', 'watermark')).toBe(1);
    expect(editDistance('watrmark', 'watermark')).toBe(1);
    expect(editDistance('watermerk', 'watermark')).toBe(1);
  });
  it('counts unrelated and two-edit pairs above 1, and equal strings as 0', () => {
    expect(editDistance('watermark', 'watermark')).toBe(0);
    expect(editDistance('wtaermrak', 'watermark')).toBe(2);
    expect(editDistance('', 'abc')).toBe(3);
    expect(editDistance('abc', '')).toBe(3);
  });
  it('works on code points, not UTF-16 units', () => {
    expect(editDistance('a😀b', 'ab')).toBe(1);
    expect(editDistance('😀😁', '😁😀')).toBe(1);
  });
});

describe('rank', () => {
  it('title before heading before body', () => {
    // Body-only record first and title record last: the order must come from the tier, not the index order.
    const idx = index(
      article('in-body', 'Cooking notes', 'We tried a watermark on the output files.'),
      heading('in-heading', 'Watermark strategy', 'Late data is dropped.'),
      article('in-title', 'Watermark basics', 'Nothing about it here.'),
    );
    const hits = rank(idx, 'watermark');
    expect(slugs(hits)).toEqual(['in-title', 'in-heading', 'in-body']);
    expect(hits.map((h) => h.tier)).toEqual(['title', 'heading', 'body']);
  });

  it('a heading record found only by its section prose is a body hit', () => {
    const idx = index(heading('h', 'Late data', 'Hold the watermark back.'), article('a', 'Watermark basics'));
    expect(rank(idx, 'watermark').map((h) => h.tier)).toEqual(['title', 'body']);
  });

  it('an article, a heading and a series title count as title, heading and title hits', () => {
    const idx = index(heading('h', 'Pipelines at scale'), series('s', 'Pipelines'), article('a', 'Pipelines in practice'));
    expect(rank(idx, 'pipelines').map((h) => [h.record.kind, h.tier])).toEqual([
      ['series', 'title'],
      ['article', 'title'],
      ['heading', 'heading'],
    ]);
  });

  it('within a tier an exact word beats a prefix, a prefix beats a typo', () => {
    const idx = index(article('typo', 'Wtaermark notes'), article('prefix', 'Watermarking notes'), article('exact', 'Watermark notes'));
    expect(slugs(rank(idx, 'watermark'))).toEqual(['exact', 'prefix', 'typo']);
  });

  it('typo prefix and case tolerance', () => {
    const idx = index(heading('wm', 'Watermark'), article('other', 'Batch loads', 'Rows arrive in chunks.'));
    for (const q of ['wtaermark', 'WATER', 'wa', 'Wa', '  watermark  ']) expect(slugs(rank(idx, q)), q).toEqual(['wm']);
    expect(rank(idx, 'w')).toEqual([]);
  });

  it('fuzzy only from 5 letters', () => {
    const idx = index(article('a', 'Fast loads'), article('b', 'Pipes everywhere'));
    // "fsat" is "fast" with a swap and "pipx" is "pipe" with a typo: 4 letters, so no fuzzy match.
    expect(rank(idx, 'fsat')).toEqual([]);
    expect(rank(idx, 'pipx')).toEqual([]);
    // A 5-letter word with the same single typo does match ("loads" with a swap).
    expect(slugs(rank(idx, 'lodas'))).toEqual(['a']);
    // Both words must be 5+ letters: a typo of a 4-letter word never matches, whatever the query length.
    expect(rank(idx, 'fastt')).toEqual([]);
    // Two edits never match.
    expect(rank(idx, 'lodsa')).toEqual([]);
    expect(rank(idx, 'ldoas')).toEqual([]);
  });

  it('ties keep the index order', () => {
    const idx = index(article('c', 'Batch notes'), article('a', 'Batch notes'), article('b', 'Batch notes'));
    expect(slugs(rank(idx, 'batch'))).toEqual(['c', 'a', 'b']);
    expect(slugs(rank(idx, 'batch'))).toEqual(slugs(rank(idx, 'batch')));
  });

  it('empty, blank and symbol-only queries match nothing', () => {
    const idx = index(article('a', 'Batch notes', 'text'));
    for (const q of ['', ' ', '\n\t', '+', '--', '?!', 'a']) expect(rank(idx, q), JSON.stringify(q)).toEqual([]);
    expect(rank(index(), 'batch')).toEqual([]);
  });

  it('every term must match, in the same record', () => {
    const idx = index(article('both', 'Batch loads', 'Verify the rows.'), article('one', 'Batch notes', 'Nothing else.'));
    expect(slugs(rank(idx, 'batch verify'))).toEqual(['both']);
    expect(slugs(rank(idx, 'batch loads'))).toEqual(['both']);
  });

  it('ignores case and accents, in the query and in the text', () => {
    const idx = index(article('cafe', 'Café ÜBER notes'), article('cjk', '数据 管道 notes'), article('sharp', 'Straße'));
    expect(slugs(rank(idx, 'CAFE'))).toEqual(['cafe']);
    expect(slugs(rank(idx, 'café'))).toEqual(['cafe']);
    expect(slugs(rank(idx, 'uber'))).toEqual(['cafe']);
    expect(slugs(rank(idx, 'ÜBER'))).toEqual(['cafe']);
    expect(slugs(rank(idx, '管道'))).toEqual(['cjk']);
    expect(slugs(rank(idx, 'STRASSE'))).toEqual([]);
    expect(slugs(rank(idx, 'straße'))).toEqual(['sharp']);
  });

  it('finds a word in the summary and the series name, as body hits', () => {
    const idx = index({ ...article('a', 'Plain title', 'Plain text.', 'About idempotent loads.'), series: 'Streaming' });
    expect(rank(idx, 'idempotent').map((h) => h.tier)).toEqual(['body']);
    expect(rank(idx, 'streaming').map((h) => h.tier)).toEqual(['body']);
  });

  it('returns each record once and never mutates the index', () => {
    const idx = index(article('a', 'Batch batch batch', 'batch batch'), heading('b', 'Batch'));
    const before = JSON.stringify(idx);
    expect(rank(idx, 'batch')).toHaveLength(2);
    expect(JSON.stringify(idx)).toBe(before);
  });

  it('#179 a pasted repeat of one word ranks like the word, under 50ms on a 200 KB index', () => {
    // 1,000 records of ~35 words, every one holding `batch` last, so each repeated term would rescan every record. The
    // filler words are under MIN_FUZZY letters, so the time is the scan itself, not the typo check (the ranker's base cost
    // on a 200 KB index is the E03-REQ-15 test below).
    const filler = Array.from({ length: 34 }, (_, i) => `w${i}`).join(' ');
    const idx = index(...Array.from({ length: 1000 }, (_, i) => article(`a-${i}`, `Record ${i}`, `${filler} batch`)));
    expect(JSON.stringify(idx).length).toBeGreaterThan(200_000);
    const single = rank(idx, 'batch'); // warm-up: builds the token cache
    // Best of 3: a loaded runner (the full suite in parallel) can stall one call; a call over 1s is #179 itself, no retry.
    const times: number[] = [];
    let pasted = single;
    do {
      const t0 = performance.now();
      pasted = rank(idx, 'batch '.repeat(5000));
      times.push(performance.now() - t0);
    } while (times.length < 3 && Math.min(...times) >= 50 && Math.max(...times) < 1000);
    expect(slugs(pasted)).toEqual(slugs(single));
    expect(Math.min(...times)).toBeLessThan(50);
  });

  it('answers under 50ms on the real index', () => {
    // The real content/ once it holds an Article, the committed fixture until then (E03-REQ-15 does the same).
    const root = getArticles(contentRoot()).length > 0 ? contentRoot() : fixtures;
    const real = buildSearchIndex(root);
    expect(real.records.length).toBeGreaterThan(0);
    // A second index at the 200 KB cap (E03-REQ-15) so a small site does not make the check trivial.
    const cap = 200_000;
    const big: SearchIndex = { v: 1, records: [] };
    for (let i = 0; big.records.length === 0 || JSON.stringify(big).length < cap; i++) {
      big.records.push(...real.records.map((r) => ({ ...r, slug: `${r.slug}-${i}`, text: `${r.text} word${i} extra${i}` })));
    }
    const queries = ['batch', 'wtaermark', 'WATER', 'wa', 'pipelines', 'batch loads', 'attention', 'attnetion', 'zzzzz', 'idempotent verify'];
    for (const idx of [real, big]) {
      const times: number[] = [];
      rank(idx, 'warm'); // builds the per-index token cache
      for (let i = 0; i < 50; i++) {
        const t0 = performance.now();
        rank(idx, queries[i % queries.length]);
        times.push(performance.now() - t0);
      }
      times.sort((a, b) => a - b);
      const median = times[25];
      process.stdout.write(`rank median of 50: ${median.toFixed(3)}ms on ${idx.records.length} records, ${JSON.stringify(idx).length} bytes\n`);
      expect(median).toBeLessThan(50);
    }
  });
});
