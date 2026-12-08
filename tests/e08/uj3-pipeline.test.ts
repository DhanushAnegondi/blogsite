import { copyFileSync, cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { CoverError, runCovers } from '../../src/art/pipeline/covers.ts';
import { clearContentCache, getArticles, getSeries } from '../../src/content/index';
import { compileMdx } from '../../src/content/mdx/compile';
import { buildSearchIndex } from '../../src/search/build-index';
import { check } from '../provenance/fetch.ts';

// UJ-3 (issue 95): publishing is a few named files. The publish set laid over the baseline fixture content either
// reaches every surface (row, series member, search hit, cover) or stops with the file name and the fault.
const root = path.resolve(__dirname, '../..');
const baseline = path.join(root, 'tests/fixtures/content');
const uj3 = path.join(root, 'tests/fixtures/uj3');
const publish = path.join(uj3, 'publish');
const cacheDir = path.join(uj3, 'cache');
const SLUG = 'uj3-new-piece';
const FILE = `${SLUG}.mdx`;
const PUBLISH_SET = ['concepts/uj3-term.md', 'series/uj3-series.md', `writing/${FILE}`];
const allow = readFileSync(path.join(root, 'tests/provenance/allow.txt'), 'utf8')
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'));

const temps: string[] = [];
const before = process.env.CONTENT_DIR;
beforeEach(() => clearContentCache());
afterAll(() => {
  if (before === undefined) delete process.env.CONTENT_DIR;
  else process.env.CONTENT_DIR = before;
  for (const dir of temps) rmSync(dir, { recursive: true, force: true });
});

const tempDir = (prefix: string): string => {
  const dir = mkdtempSync(path.join(tmpdir(), prefix));
  temps.push(dir);
  return dir;
};

/** Baseline + publish set in a temp content root; `bad` replaces the new Article with one broken copy. */
function assemble(bad?: string): string {
  const dir = tempDir('uj3-');
  cpSync(baseline, dir, { recursive: true });
  cpSync(publish, dir, { recursive: true });
  if (bad) copyFileSync(path.join(uj3, 'bad', bad), path.join(dir, 'writing', FILE));
  process.env.CONTENT_DIR = dir; // remarkConcepts reads the concept files through CONTENT_DIR
  return dir;
}

/** Every file under `dir`, relative, forward slashes, sorted. */
const files = (dir: string): string[] =>
  (readdirSync(dir, { recursive: true }) as string[])
    .filter((f) => statSync(path.join(dir, f)).isFile())
    .map((f) => f.split(path.sep).join('/'))
    .sort();

const coverPaths = (contentDir: string, manifestPath = path.join(uj3, 'no-manifest.json')) => ({
  contentDir,
  manifestPath,
  imagesDir: path.join(uj3, 'no-images'),
  stickersDir: path.join(root, 'public/stickers'),
  outDir: tempDir('uj3-covers-'),
  slug: SLUG,
});

/** The error a step throws or rejects with, or null when it succeeds. */
async function errorOf(step: () => unknown): Promise<Error | null> {
  try {
    await step();
    return null;
  } catch (e) {
    return e as Error;
  }
}

const piece = (dir: string) => getArticles(dir).find((a) => a.slug === SLUG)!;

describe('uj3', () => {
  it('fixture becomes row, member, hit', async () => {
    const dir = assemble();

    const articles = getArticles(dir);
    expect(articles.length).toBeGreaterThanOrEqual(2);
    expect(articles[0].slug, 'the new piece is newest: a newer baseline Article moves its date on purpose').toBe(SLUG);
    const article = articles[0];
    expect(article.humanized).toBeTruthy();
    expect(existsSync(path.join(uj3, 'results/e08/humanizer', `${SLUG}.md`))).toBe(true);

    expect(getSeries(dir).find((s) => s.slug === 'uj3-series')?.members).toEqual([{ slug: SLUG }]);
    expect(await compileMdx(article.body, undefined, article.file)).toBeTypeOf('function');
    expect(check(article, { cacheDir, allow })).toEqual([]);

    const covers = coverPaths(dir);
    const written = await runCovers(covers);
    expect(written.sort()).toEqual([`${SLUG}@1x.webp`, `${SLUG}@2x.webp`]);
    for (const f of written) expect(existsSync(path.join(covers.outDir, f)), f).toBe(true);

    const records = buildSearchIndex(dir).records.filter((r) => r.slug === SLUG);
    expect(records.filter((r) => r.kind === 'article')).toHaveLength(1);
    expect(records.filter((r) => r.kind === 'heading').length).toBeGreaterThanOrEqual(1);
  }, 60_000);

  it('failures name the file and the fault', async () => {
    let dir = assemble('missing-field.mdx');
    const missing = await errorOf(() => getArticles(dir));
    expect(missing, 'missing field: the loader accepted it').toBeInstanceOf(Error);
    expect(missing?.message, 'missing field').toContain(FILE);
    expect(missing?.message, 'missing field').toContain('field "title": is missing');

    dir = assemble('untraced-number.mdx');
    const problems = check(piece(dir), { cacheDir, allow });
    expect(problems.some((p) => p.includes(FILE) && p.endsWith('numeral 42 has no fact')), problems.join('\n')).toBe(true);

    dir = assemble('unknown-concept.mdx');
    const article = piece(dir);
    const unknown = await errorOf(() => compileMdx(article.body, undefined, article.file));
    expect(unknown, 'unknown concept: the compile accepted it').toBeInstanceOf(Error);
    expect(unknown?.message, 'unknown concept').toContain(FILE);
    expect(unknown?.message, 'unknown concept').toContain('<Concept id="no-such-term"> names no concept');

    dir = assemble('uncleared-cover.mdx');
    const refused = await errorOf(() => runCovers(coverPaths(dir, path.join(uj3, 'bad/covers-manifest.json'))));
    expect(refused, 'uncleared cover').toBeInstanceOf(CoverError);
    expect(refused?.message).toContain(FILE);
    expect(refused?.message).toContain('cover manifest entry "uj3-pending"');
    expect(refused?.message).toContain('refused');
  }, 60_000);

  it('publishing adds exactly the publish set', () => {
    expect(files(publish)).toEqual(PUBLISH_SET);
    // An Article joining an existing series with known concepts adds the .mdx only; a cover image adds one manifest entry.
    const dir = assemble();
    const base = files(baseline);
    expect(base.length).toBeGreaterThan(0);
    expect(files(dir).filter((f) => !base.includes(f))).toEqual(PUBLISH_SET);
    for (const f of base) expect(readFileSync(path.join(dir, f)).equals(readFileSync(path.join(baseline, f))), f).toBe(true);
  });
});
