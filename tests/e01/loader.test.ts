import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { ContentError, clearContentCache, getArticles, getSeries, readCollection } from '../../src/content/index';

const fixtures = path.resolve(__dirname, '../fixtures/content');
const tmpRoots: string[] = [];

// A fresh copy of the fixture tree so a test can break one file without touching the shared fixtures.
function copyOfFixtures(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'blogsite-content-'));
  tmpRoots.push(root);
  cpSync(fixtures, root, { recursive: true });
  return root;
}

// A valid site with nothing in it: the two required folders, both empty.
function emptySite(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'blogsite-empty-site-'));
  tmpRoots.push(root);
  mkdirSync(path.join(root, 'writing'));
  mkdirSync(path.join(root, 'series'));
  return root;
}

function editFile(root: string, rel: string, edit: (text: string) => string): void {
  const file = path.join(root, rel);
  writeFileSync(file, edit(readFileSync(file, 'utf8')));
}

function thrown(fn: () => unknown): ContentError {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(ContentError);
    return e as ContentError;
  }
  throw new Error('expected the loader to throw');
}

beforeEach(() => clearContentCache());
afterAll(() => tmpRoots.forEach((r) => rmSync(r, { recursive: true, force: true })));

describe('loader', () => {
  it('returns one typed Article per file', () => {
    const articles = getArticles(fixtures);
    expect(articles.map((a) => a.slug)).toEqual(['uj1-fixture', 'third-post', 'second-post', 'first-post']); // newest first (uj1-fixture: E02 #47)
    const first = articles.find((a) => a.slug === 'first-post')!;
    expect(first).toMatchObject({
      title: 'First post',
      slug: 'first-post',
      date: '2026-11-01',
      summary: 'Summary of First post.',
      series: 'pipelines',
      status: 'published',
      humanized: '2026-11-02',
      sticker: 'hello',
      cover: 'sticker',
      headline_fact: { id: 'rows', value: '4,200', unit: 'rows/s' },
    });
    expect(first.sources).toHaveLength(2);
    expect(first.sources[0]).toMatchObject({ id: 'main', visibility: 'public', ref: expect.any(String) });
    expect(first.facts[0]).toMatchObject({ id: 'rows', source: 'main', path: 'src/main.py', lines: '10-12' });
    expect(first.body).toContain('Body of First post.');
  });

  it('missing field names file and field', () => {
    const root = copyOfFixtures();
    editFile(root, 'writing/second-post.mdx', (t) => t.replace(/^date: .*\n/m, ''));
    const err = thrown(() => getArticles(root));
    expect(err.field).toBe('date');
    expect(err.file).toMatch(/writing\/second-post\.mdx$/);
    expect(err.message).toContain('second-post.mdx');
    expect(err.message).toContain('date');
  });

  it('drafts and unhumanized are excluded', () => {
    const slugs = getArticles(fixtures).map((a) => a.slug);
    expect(slugs).not.toContain('wip-draft'); // status: draft
    expect(slugs).not.toContain('not-humanized'); // published, no humanized date
    expect(slugs).toHaveLength(4);
  });

  it('series members keep order and planned', () => {
    const series = getSeries(fixtures);
    const pipelines = series.find((s) => s.slug === 'pipelines')!;
    expect(pipelines).toMatchObject({ title: 'Pipelines', call_letters: 'PIP', stock: 'orange' });
    expect(pipelines.description).toContain('pipelines');
    expect(pipelines.members).toEqual([{ slug: 'first-post' }, { slug: 'second-post' }, { planned: 'Idempotent loads' }]);
    const papers = series.find((s) => s.slug === 'papers')!;
    expect(papers.members[0]).toEqual({ planned: 'Attention revisited' });
    expect('slug' in papers.members[0]).toBe(false);
  });

  it('orphan series fails', () => {
    const root = copyOfFixtures();
    rmSync(path.join(root, 'series/papers.md'));
    const err = thrown(() => getArticles(root));
    expect(err.field).toBe('series');
    expect(err.message).toContain('papers');
    expect(err.file).toMatch(/(not-humanized|third-post)\.mdx$/); // both articles of `papers`; the first by file name is reported
  });

  it('private source forbids url', () => {
    const root = copyOfFixtures();
    editFile(root, 'writing/first-post.mdx', (t) =>
      t.replace('    ref: 89abcdef0123456789abcdef0123456789abcdef', '    ref: 89abcdef0123456789abcdef0123456789abcdef\n    url: https://github.com/dhanush/private-work'),
    );
    const err = thrown(() => getArticles(root));
    expect(err.field).toBe('sources.1.url');
    expect(err.file).toMatch(/first-post\.mdx$/);
  });

  it('one collection reader', () => {
    const rows = readCollection('series', fixtures);
    expect(rows.map((r) => r.slug).sort()).toEqual(['papers', 'pipelines']);
    expect(rows.find((r) => r.slug === 'papers')!.data).toMatchObject({ call_letters: 'PPR', stock: 'cyan' });
    expect(readCollection('writing', fixtures)).toHaveLength(6); // unfiltered: every file
  });

  it('one new file adds one Article', () => {
    const root = copyOfFixtures();
    expect(getArticles(root)).toHaveLength(4);
    clearContentCache();
    cpSync(path.join(root, 'writing/first-post.mdx'), path.join(root, 'writing/fourth-post.mdx'));
    editFile(root, 'writing/fourth-post.mdx', (t) => t.replace('sticker: hello', 'sticker: sweet'));
    const articles = getArticles(root);
    expect(articles).toHaveLength(5);
    expect(articles.map((a) => a.slug)).toContain('fourth-post');
  });
});

describe('loader dates', () => {
  const setDate = (root: string, key: 'date' | 'humanized', value: string) =>
    editFile(root, 'writing/first-post.mdx', (t) => t.replace(new RegExp(`^${key}: .*$`, 'm'), `${key}: ${value}`));

  it('an impossible unquoted date fails instead of rolling over', () => {
    const root = copyOfFixtures();
    setDate(root, 'date', '2026-02-30');
    const err = thrown(() => getArticles(root));
    expect(err.field).toBe('date');
    expect(err.file).toMatch(/first-post\.mdx$/);
  });

  it('an impossible quoted date and an impossible humanized date fail the same way', () => {
    const root = copyOfFixtures();
    setDate(root, 'date', '"2026-02-30"');
    expect(thrown(() => getArticles(root)).field).toBe('date');
    clearContentCache();
    setDate(root, 'date', '2026-11-01');
    setDate(root, 'humanized', '2026-04-31');
    expect(thrown(() => getArticles(root)).field).toBe('humanized');
  });

  it('a valid date reads the same quoted or not, leap day included', () => {
    const root = copyOfFixtures();
    for (const [raw, iso] of [['2026-11-01', '2026-11-01'], ['"2026-11-01"', '2026-11-01'], ['2028-02-29', '2028-02-29']] as const) {
      clearContentCache();
      setDate(root, 'date', raw);
      setDate(root, 'humanized', raw);
      const first = getArticles(root).find((a) => a.slug === 'first-post')!;
      expect([first.date, first.humanized]).toEqual([iso, iso]);
    }
  });
});

describe('loader cross-file rules', () => {
  it('a bad field value names the nested field', () => {
    const root = copyOfFixtures();
    editFile(root, 'writing/first-post.mdx', (t) => t.replace('sticker: hello', 'sticker: nope'));
    const err = thrown(() => getArticles(root));
    expect(err).toMatchObject({ field: 'sticker' });
  });

  it('headline_fact must name a fact', () => {
    const root = copyOfFixtures();
    editFile(root, 'writing/first-post.mdx', (t) => t.replace(/^( {2}id: )rows$(?=\r?\n {2}value)/m, '$1nothing'));
    expect(thrown(() => getArticles(root)).field).toBe('headline_fact.id');
  });

  it('headline_fact value must appear in the text of the fact it names', () => {
    const root = copyOfFixtures();
    editFile(root, 'writing/first-post.mdx', (t) => t.replace(/^ {2}value: .*$/m, '  value: "9,999"'));
    const err = thrown(() => getArticles(root));
    expect(err.field).toBe('headline_fact.value');
    expect(err.file).toMatch(/first-post\.mdx$/);
    clearContentCache();
    editFile(root, 'writing/first-post.mdx', (t) => t.replace(/^ {2}value: .*$/m, '  value: "4,200"'));
    expect(getArticles(root).find((a) => a.slug === 'first-post')!.headline_fact).toEqual({ id: 'rows', value: '4,200', unit: 'rows/s' });
  });

  it('headline_fact needs a value', () => {
    const root = copyOfFixtures();
    editFile(root, 'writing/first-post.mdx', (t) => t.replace(/^ {2}value: .*\r?\n/m, ''));
    expect(thrown(() => getArticles(root)).field).toBe('headline_fact.value');
  });

  it('two Articles of one series cannot share a sticker', () => {
    const root = copyOfFixtures();
    editFile(root, 'writing/second-post.mdx', (t) => t.replace('sticker: nice', 'sticker: hello'));
    const err = thrown(() => getArticles(root));
    expect(err.field).toBe('sticker');
  });

  it('call letters are unique across series', () => {
    const root = copyOfFixtures();
    editFile(root, 'series/papers.md', (t) => t.replace('PPR', 'PIP'));
    expect(thrown(() => getSeries(root)).field).toBe('call_letters');
  });

  it('a series member must name an existing file', () => {
    const root = copyOfFixtures();
    editFile(root, 'series/pipelines.md', (t) => t.replace('slug: second-post', 'slug: ghost-post'));
    const err = thrown(() => getSeries(root));
    expect(err.field).toBe('members.1.slug');
    expect(err.file).toMatch(/series\/pipelines\.md$/);
  });

  it('the fixture tree has no stray files', () => {
    expect(readdirSync(path.join(fixtures, 'writing')).every((f) => f.endsWith('.mdx'))).toBe(true);
  });
});

describe('loader missing content root (#128)', () => {
  it('a missing root throws a ContentError naming the resolved path', () => {
    const missing = path.join(tmpdir(), 'blogsite-no-such-root-128');
    for (const call of [() => getArticles(missing), () => getSeries(missing), () => readCollection('writing', missing)]) {
      const err = thrown(call);
      expect(err.file).toBe(missing);
      expect(err.field).toBe('content root');
      expect(err.message).toContain(missing);
      expect(err.message).toContain('CONTENT_DIR');
    }
  });

  it('a root holding neither writing/ nor series/ throws, naming the path and both folders (#153)', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'blogsite-empty-'));
    tmpRoots.push(root);
    for (const call of [() => getArticles(root), () => getSeries(root)]) {
      const err = thrown(call);
      expect(err.file).toBe(root);
      expect(err.field).toBe('content root');
      expect(err.message).toContain('writing/');
      expect(err.message).toContain('series/');
    }
  });

  it('an empty CONTENT_DIR does not silently mean the working directory (#153)', () => {
    const before = process.env.CONTENT_DIR;
    process.env.CONTENT_DIR = '';
    try {
      expect(thrown(() => getArticles()).field).toBe('content root');
      expect(thrown(() => getSeries()).field).toBe('content root');
    } finally {
      if (before === undefined) delete process.env.CONTENT_DIR;
      else process.env.CONTENT_DIR = before;
    }
  });

  it('a root with empty writing/ and series/ folders is valid: no Articles, no Series', () => {
    const root = emptySite();
    expect(getArticles(root)).toEqual([]);
    expect(getSeries(root)).toEqual([]);
  });

  it('the repository content/ is a valid site (CI builds it by default)', () => {
    const repoContent = path.resolve(__dirname, '../../content');
    expect(() => getArticles(repoContent)).not.toThrow();
    expect(() => getSeries(repoContent)).not.toThrow();
  });

  it('a root with only writing/ still loads (one required folder is enough to be a site)', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'blogsite-half-'));
    tmpRoots.push(root);
    mkdirSync(path.join(root, 'writing'));
    expect(getSeries(root)).toEqual([]);
  });

  it('a root without an optional collection folder still reads it as empty', () => {
    expect(readCollection('no-such-collection', fixtures)).toEqual([]);
    expect(readCollection('no-such-collection', emptySite())).toEqual([]);
  });
});

describe('loader messages say the one fix (#129)', () => {
  it('a series member that is neither { slug } nor { planned } says so', () => {
    const root = copyOfFixtures();
    editFile(root, 'series/pipelines.md', (t) => t.replace('planned: Idempotent loads', 'plan: Idempotent loads'));
    const err = thrown(() => getSeries(root));
    expect(err.field).toBe('members.2');
    expect(err.file).toMatch(/series\/pipelines\.md$/);
    expect(err.message).toMatch(/slug/);
    expect(err.message).toMatch(/planned/);
    expect(err.message).not.toMatch(/Invalid input$/);
  });

  it('a blank humanized says to give a date or remove the key', () => {
    const root = copyOfFixtures();
    editFile(root, 'writing/first-post.mdx', (t) => t.replace(/^humanized: .*$/m, 'humanized:'));
    const err = thrown(() => getArticles(root));
    expect(err.field).toBe('humanized');
    expect(err.file).toMatch(/first-post\.mdx$/);
    expect(err.message).toContain('YYYY-MM-DD');
    expect(err.message).toMatch(/remove the key/);
    expect(err.message).not.toMatch(/received null/);
  });

  it('a blank required field says to give it a value, never to remove the key (#154)', () => {
    const root = copyOfFixtures();
    editFile(root, 'writing/first-post.mdx', (t) => t.replace(/^summary: .*$/m, 'summary:'));
    const err = thrown(() => getArticles(root));
    expect(err.field).toBe('summary');
    expect(err.message).toContain('is blank: give it a value');
    expect(err.message).not.toMatch(/remove the key/);
  });

  it('a blank required date says to give it a value as YYYY-MM-DD, never to remove the key (#154)', () => {
    const root = copyOfFixtures();
    editFile(root, 'writing/first-post.mdx', (t) => t.replace(/^date: .*$/m, 'date:'));
    const err = thrown(() => getArticles(root));
    expect(err.field).toBe('date');
    expect(err.message).toContain('give it a value as YYYY-MM-DD');
    expect(err.message).not.toMatch(/remove the key/);
  });

  it("a quoted-empty date or humanized says is blank, not zod's Invalid ISO date (#159)", () => {
    for (const [key, field] of [['date', 'date'], ['humanized', 'humanized']] as const) {
      const root = copyOfFixtures();
      editFile(root, 'writing/first-post.mdx', (t) => t.replace(new RegExp(`^${key}: .*$`, 'm'), `${key}: ''`));
      const err = thrown(() => getArticles(root));
      expect(err.field).toBe(field);
      expect(err.file).toMatch(/first-post\.mdx$/);
      expect(err.message).toContain('is blank: give it a value as YYYY-MM-DD');
      expect(err.message).not.toMatch(/Invalid ISO date/);
    }
  });

  it('a whitespace-only summary or title fails as blank (#159)', () => {
    for (const key of ['summary', 'title']) {
      const root = copyOfFixtures();
      editFile(root, 'writing/first-post.mdx', (t) => t.replace(new RegExp(`^${key}: .*$`, 'm'), `${key}: "   "`));
      const err = thrown(() => getArticles(root));
      expect(err.field).toBe(key);
      expect(err.message).toContain('is blank: give it a value');
      expect(err.message).not.toMatch(/remove the key/);
    }
  });

  it('a series member with slug: "" gets the friendly message, not zod text (#154)', () => {
    const root = copyOfFixtures();
    editFile(root, 'series/pipelines.md', (t) => t.replace('planned: Idempotent loads', 'slug: ""'));
    const err = thrown(() => getSeries(root));
    expect(err.field).toBe('members.2.slug');
    expect(err.message).toContain('is blank: give it a value');
    expect(err.message).not.toMatch(/Too small|expected string/);
  });

  it('a missing required field says it is missing and how to add it', () => {
    const root = copyOfFixtures();
    editFile(root, 'writing/second-post.mdx', (t) => t.replace(/^summary: .*\n/m, ''));
    const err = thrown(() => getArticles(root));
    expect(err.field).toBe('summary');
    expect(err.message).toMatch(/missing/);
    expect(err.message).not.toMatch(/received undefined/);
  });

  it('a file with two problems lists both fields in one error', () => {
    const root = copyOfFixtures();
    editFile(root, 'writing/second-post.mdx', (t) => t.replace(/^date: .*\n/m, '').replace(/^summary: .*\n/m, ''));
    const err = thrown(() => getArticles(root));
    expect(err.field).toBe('date'); // the first, kept for callers that read one field
    expect(err.fields).toEqual(['date', 'summary']);
    expect(err.message).toContain('"date"');
    expect(err.message).toContain('"summary"');
    expect(err.message).toContain('second-post.mdx');
  });

  it('a file with one problem lists one field', () => {
    const root = copyOfFixtures();
    editFile(root, 'writing/first-post.mdx', (t) => t.replace('sticker: hello', 'sticker: nope'));
    expect(thrown(() => getArticles(root)).fields).toEqual(['sticker']);
  });
});

describe('headline_fact.value is a whole number token of the fact text (#134)', () => {
  const setValue = (root: string, value: string) => editFile(root, 'writing/first-post.mdx', (t) => t.replace(/^ {2}value: .*$/m, `  value: ${value}`));
  const loads = (root: string) => getArticles(root).find((a) => a.slug === 'first-post')!.headline_fact;
  const fails = (root: string) => {
    clearContentCache();
    const err = thrown(() => getArticles(root));
    expect(err.field).toBe('headline_fact.value');
    expect(err.file).toMatch(/first-post\.mdx$/);
    return err;
  };

  it('a piece of the number is rejected', () => {
    for (const v of ['"4"', '"200"', '"20"', '"42"']) {
      const root = copyOfFixtures();
      setValue(root, v);
      fails(root);
    }
  });

  it('whitespace and punctuation only are rejected, and so are words', () => {
    for (const v of ['" "', '","', '"rows"']) {
      const root = copyOfFixtures();
      setValue(root, v);
      fails(root);
    }
  });

  it('the whole number passes', () => {
    const root = copyOfFixtures();
    setValue(root, '"4,200"');
    expect(loads(root)).toEqual({ id: 'rows', value: '4,200', unit: 'rows/s' });
  });

  it('a value must not start or end inside a longer number', () => {
    const root = copyOfFixtures();
    editFile(root, 'writing/first-post.mdx', (t) => t.replace('text: 4,200 rows per second', 'text: 14,200 rows per second'));
    fails(root);
    const other = copyOfFixtures();
    editFile(other, 'writing/first-post.mdx', (t) => t.replace('text: 4,200 rows per second', 'text: 112 rows per second').replace(/^ {2}value: .*$/m, '  value: "12"'));
    fails(other);
    const decimal = copyOfFixtures();
    editFile(decimal, 'writing/first-post.mdx', (t) => t.replace('text: 4,200 rows per second', 'text: 1.2 s median').replace(/^ {2}value: .*$/m, '  value: "12"'));
    fails(decimal);
  });

  it('a number next to a sentence point or a unit still matches', () => {
    for (const [text, value] of [['Median 12.', '12'], ['12ms median', '12'], ['(1.2) ratio', '1.2'], ['up 30% in 2026', '30'], ['4.50 s median', '4.50']] as const) {
      const root = copyOfFixtures();
      editFile(root, 'writing/first-post.mdx', (t) => t.replace('text: 4,200 rows per second', `text: ${JSON.stringify(text)}`).replace(/^ {2}value: .*$/m, `  value: ${JSON.stringify(value)}`));
      expect(loads(root)!.value).toBe(value);
      clearContentCache();
    }
  });

  it('a bare YAML number that does not round-trip fails and says to quote it', () => {
    const root = copyOfFixtures();
    editFile(root, 'writing/first-post.mdx', (t) => t.replace('text: 4,200 rows per second', 'text: 4.50 s median').replace(/^ {2}value: .*$/m, '  value: 4.50'));
    const err = fails(root);
    expect(err.message).toMatch(/quote/i);
  });
});
