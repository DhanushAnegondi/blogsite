import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { clearContentCache, getArticles, contentRoot } from '../../src/content/index';
import { buildSearchIndex } from '../../src/search/build-index';
import type { SearchRecord } from '../../src/search/types';
import { GET, dynamic } from '../../app/search-index.json/route';

const fixtures = path.resolve(__dirname, '../fixtures/index-content');
/** E03-REQ-15: 200 KB raw. Read as 200,000 bytes, the stricter of the two readings of "KB". */
const INDEX_LIMIT_BYTES = 200_000;
/** The raw size of the serialized index in UTF-8 bytes (not characters: CJK text is 3 bytes a character). */
const indexBytes = (json: string): number => Buffer.byteLength(json, 'utf8');
const tmpRoots: string[] = [];
beforeEach(() => clearContentCache());
afterEach(() => vi.unstubAllEnvs());
afterAll(() => tmpRoots.forEach((r) => rmSync(r, { recursive: true, force: true })));

type Piece = { slug: string; title?: string; series?: string; status?: 'draft' | 'published'; humanized?: boolean; date?: string; body: string };
const STICKERS = ['bloom', 'click-go', 'gogo', 'hello', 'move-it', 'nice', 'sweet', 'wow', 'yay', 'zoom'];

/** A real content tree on disk, so the loader (and its rules) produce what the index reads. */
function site(pieces: Piece[], seriesFiles: Record<string, string> = {}): string {
  const root = mkdtempSync(path.join(tmpdir(), 'blogsite-index-'));
  tmpRoots.push(root);
  mkdirSync(path.join(root, 'writing'));
  mkdirSync(path.join(root, 'series'));
  const members = pieces.map((p) => `  - slug: ${p.slug}`).join('\n');
  const defaults: Record<string, string> = {
    pipelines: `title: Pipelines\ndescription: Data pipelines built from real repo material.\ncall_letters: PIP\nstock: orange\nmembers:\n${members}\n  - planned: Streaming without tears`,
    ...seriesFiles,
  };
  for (const [slug, fm] of Object.entries(defaults)) writeFileSync(path.join(root, 'series', `${slug}.md`), `---\n${fm}\n---\n`);
  pieces.forEach((p, i) => {
    const fm = [
      `title: ${JSON.stringify(p.title ?? `Piece ${p.slug}`)}`,
      `date: ${p.date ?? `2026-11-${String(10 + i).padStart(2, '0')}`}`,
      `summary: ${JSON.stringify(`Summary of ${p.slug}.`)}`,
      `series: ${p.series ?? 'pipelines'}`,
      `status: ${p.status ?? 'published'}`,
      p.humanized === false ? '' : 'humanized: 2026-11-30',
      `sticker: ${STICKERS[i]}`,
      'cover: sticker',
      'sources:',
      '  - id: secret',
      '    repo: dhanush/private-work-repo',
      '    visibility: private',
      '    ref: 89abcdef0123456789abcdef0123456789abcdef',
      'facts: []',
    ]
      .filter(Boolean)
      .join('\n');
    writeFileSync(path.join(root, 'writing', `${p.slug}.mdx`), `---\n${fm}\n---\n\n${p.body}\n`);
  });
  return root;
}

const BATCH = [
  'Intro paragraph here.',
  '',
  '## Load strategy',
  '',
  'Batch first. Then verify.',
  '',
  '```python',
  'secret_code_word = 1',
  '```',
  '',
  '### Retry rules',
  '',
  'Retries are idempotent.',
  '',
  '## Results',
  '',
  '| col | val |',
  '|-----|-----|',
  '| x   | y   |',
].join('\n');

const of = (records: SearchRecord[], kind: SearchRecord['kind']) => records.filter((r) => r.kind === kind);

describe('search index', () => {
  it('records from published content', () => {
    const root = site([
      { slug: 'batch-loads', title: 'Batch loads', body: BATCH, date: '2026-11-12' },
      { slug: 'plain-note', title: 'A plain note', body: 'Just one paragraph, no headings.', date: '2026-11-05' },
    ]);
    const index = buildSearchIndex(root);
    expect(index.v).toBe(1);

    // One article record per published Article, newest first; text is the loader's prose.
    const articles = getArticles(root);
    expect(of(index.records, 'article')).toEqual(
      articles.map((a) => ({
        kind: 'article',
        slug: a.slug,
        title: a.title,
        summary: a.summary,
        series: 'Pipelines',
        text: a.proseText,
      })),
    );
    expect(of(index.records, 'article').map((r) => r.slug)).toEqual(['batch-loads', 'plain-note']);

    // Heading records: anchor equals the loader's heading id, text is that section's prose (hand-derived from BATCH).
    const batch = articles.find((a) => a.slug === 'batch-loads')!;
    expect(of(index.records, 'heading')).toEqual([
      { kind: 'heading', slug: 'batch-loads', anchor: 'load-strategy', title: 'Load strategy', series: 'Pipelines', text: 'Batch first. Then verify.' },
      { kind: 'heading', slug: 'batch-loads', anchor: 'retry-rules', title: 'Retry rules', series: 'Pipelines', text: 'Retries are idempotent.' },
      { kind: 'heading', slug: 'batch-loads', anchor: 'results', title: 'Results', series: 'Pipelines', text: 'col\nval\nx\ny' },
    ]);
    expect(of(index.records, 'heading').map((r) => r.anchor)).toEqual(batch.headings.map((h) => h.id));
    expect(JSON.stringify(index)).not.toContain('secret_code_word'); // code is not prose

    // Series records: every series, with its description.
    expect(of(index.records, 'series')).toEqual([
      { kind: 'series', slug: 'pipelines', title: 'Pipelines', summary: 'Data pipelines built from real repo material.', series: 'Pipelines', text: 'Data pipelines built from real repo material.' },
    ]);
  });

  it('files prose under the right heading when a paragraph repeats a later heading (#178)', () => {
    const root = site([{ slug: 'echo', body: ['## Results', '', 'Setup', '', '## Setup', '', 'real setup text.'].join('\n') }]);
    expect(of(buildSearchIndex(root).records, 'heading').map((r) => [r.title, r.text])).toEqual([
      ['Results', 'Setup'],
      ['Setup', 'real setup text.'],
    ]);
  });

  it('reads the committed fixture tree', () => {
    const index = buildSearchIndex(fixtures);
    expect(of(index.records, 'article').map((r) => r.slug)).toEqual(['attention-revisited', 'batch-loads', 'idempotent-loads']);
    expect(of(index.records, 'series').map((r) => r.slug)).toEqual(['papers', 'pipelines']);
  });

  it('drafts absent', () => {
    const root = site([
      { slug: 'live-one', title: 'Live one', body: 'Visible words.' },
      { slug: 'hush-draft', title: 'Zebra-draft-title', status: 'draft', body: '## Zebra-draft-heading\n\nZebra-draft-body.' },
      { slug: 'not-humanized', title: 'Zebra-unhumanized-title', humanized: false, body: 'Zebra-unhumanized-body.' },
    ]);
    const json = JSON.stringify(buildSearchIndex(root));
    expect(of(JSON.parse(json).records, 'article').map((r: SearchRecord) => r.slug)).toEqual(['live-one']);
    for (const leak of ['hush-draft', 'not-humanized', 'Zebra']) expect(json).not.toContain(leak);
    // Private source material never enters a record.
    expect(json).not.toContain('private-work-repo');
  });

  it('is deterministic', () => {
    const root = site([
      { slug: 'one', body: BATCH, date: '2026-11-12' },
      { slug: 'two', body: BATCH, date: '2026-11-12' },
      { slug: 'three', body: 'No headings.', date: '2026-11-01' },
    ]);
    const first = JSON.stringify(buildSearchIndex(root));
    clearContentCache();
    expect(JSON.stringify(buildSearchIndex(root))).toBe(first);
    expect(of(JSON.parse(first).records, 'article').map((r: SearchRecord) => r.slug)).toEqual(['one', 'two', 'three']); // same date: slug order
  });

  describe('boundaries', () => {
    it('no articles: an empty site still yields a valid index', () => {
      const root = site([], { pipelines: 'title: Pipelines\ndescription: Nothing yet.\ncall_letters: PIP\nstock: orange\nmembers: []' });
      const index = buildSearchIndex(root);
      expect(index.records.map((r) => r.kind)).toEqual(['series']);
      const bare = mkdtempSync(path.join(tmpdir(), 'blogsite-index-bare-'));
      tmpRoots.push(bare);
      mkdirSync(path.join(bare, 'writing'));
      expect(buildSearchIndex(bare)).toEqual({ v: 1, records: [] });
    });

    it('an article without headings gets one record and no heading record', () => {
      const index = buildSearchIndex(site([{ slug: 'plain', body: 'Only prose.' }]));
      expect(index.records.map((r) => r.kind)).toEqual(['article', 'series']);
    });

    it('unicode survives, anchors still equal the loader ids', () => {
      const body = '## Café au lait\n\nCrème brûlée 日本語 テキスト.\n\n## 日本語の見出し\n\nÜber naïve — “quotes” and an emoji 🙂.';
      const root = site([{ slug: 'uni', title: 'Ünïcode ✓', body }]);
      const index = JSON.parse(JSON.stringify(buildSearchIndex(root))) as { records: SearchRecord[] };
      const headings = of(index.records, 'heading');
      expect(headings.map((h) => h.anchor)).toEqual(getArticles(root)[0].headings.map((h) => h.id));
      expect(headings.map((h) => [h.title, h.text])).toEqual([
        ['Café au lait', 'Crème brûlée 日本語 テキスト.'],
        ['日本語の見出し', 'Über naïve — “quotes” and an emoji 🙂.'],
      ]);
      expect(of(index.records, 'article')[0].title).toBe('Ünïcode ✓');
    });

    it('repeated heading text keeps each section apart', () => {
      const root = site([{ slug: 'dupes', body: '## Notes\n\nfirst notes.\n\n## Notes\n\nsecond notes.' }]);
      const headings = of(buildSearchIndex(root).records, 'heading');
      expect(headings.map((h) => [h.anchor, h.text])).toEqual([
        ['notes', 'first notes.'],
        ['notes-1', 'second notes.'],
      ]);
    });

    it('a heading with no prose under it keeps an empty text', () => {
      const root = site([{ slug: 'bare-head', body: '## Empty\n\n## Full\n\nWords.' }]);
      expect(of(buildSearchIndex(root).records, 'heading').map((h) => [h.title, h.text])).toEqual([
        ['Empty', ''],
        ['Full', 'Words.'],
      ]);
    });

    it('a very long body is kept whole and counted in bytes, not characters', () => {
      const body = `## Long\n\n${'日'.repeat(70_000)}`; // 70,000 characters, 210,000 UTF-8 bytes
      const index = buildSearchIndex(site([{ slug: 'long', body }]));
      const json = JSON.stringify(index);
      expect(of(index.records, 'article')[0].text.length).toBeGreaterThan(70_000);
      expect(json.length).toBeLessThan(INDEX_LIMIT_BYTES * 2);
      expect(indexBytes(json)).toBeGreaterThan(INDEX_LIMIT_BYTES);
      expect(indexBytes(json)).toBeGreaterThan(json.length);
    });
  });

  it('size limit', () => {
    // The real content/ once it holds an Article, the committed fixture until then (E03-REQ-15).
    const root = getArticles(contentRoot()).length > 0 ? contentRoot() : fixtures;
    const bytes = indexBytes(JSON.stringify(buildSearchIndex(root)));
    expect(bytes).toBeLessThanOrEqual(INDEX_LIMIT_BYTES);
    expect(INDEX_LIMIT_BYTES).toBeLessThanOrEqual(200 * 1024);
    // The check itself notices an index over the cap.
    const fat = site([{ slug: 'fat', body: `${'word '.repeat(45_000)}` }]);
    expect(indexBytes(JSON.stringify(buildSearchIndex(fat)))).toBeGreaterThan(INDEX_LIMIT_BYTES);
  });

  describe('route', () => {
    it('is force-static and serves the same JSON as the builder', async () => {
      expect(dynamic).toBe('force-static');
      vi.stubEnv('CONTENT_DIR', fixtures);
      const res = await GET();
      expect(res.headers.get('content-type')).toMatch(/^application\/json/);
      expect(await res.text()).toBe(JSON.stringify(buildSearchIndex(fixtures)));
    });
  });
});
