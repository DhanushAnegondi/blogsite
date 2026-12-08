import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import * as childProcess from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { articleSchema } from '../../src/content/schema/article';
import { readCollection } from '../../src/content/index';
import { cachePath, check, checkNumerals, checkQuotes, normalise, numeralsIn, quoteCheckSkip, quoteFound, type Article } from './fetch.ts';

// The subprocess functions throw: the suite must prove it never reaches git or gh (AC-5).
vi.mock('node:child_process', () => {
  const boom = () => vi.fn(() => { throw new Error('the provenance test must not start a process'); });
  return { execFileSync: boom(), execSync: boom(), spawnSync: boom(), spawn: boom(), exec: boom(), execFile: boom() };
});

const here = __dirname;
const fixture = path.resolve(here, '../fixtures/provenance');
const out = path.resolve(here, 'out');
const allow = readFileSync(path.join(here, 'allow.txt'), 'utf8')
  .split(/\r?\n/)
  .map((l) => l.trim())
  .filter((l) => l && !l.startsWith('#'));
const tmpRoots: string[] = [];

/** The Article `file` of a content root, parsed the way the loader parses it (same reader, same schema). */
function articleIn(contentRoot: string, slug: string): Article {
  const entry = readCollection('writing', contentRoot).find((e) => e.slug === slug)!;
  const parsed = articleSchema.safeParse(entry.data);
  if (!parsed.success) throw new Error(`${entry.file}: ${parsed.error.issues[0].path.join('.')}: ${parsed.error.issues[0].message}`);
  return { file: entry.file, body: entry.body, ...parsed.data };
}

// A fresh copy of the fixture. The private cache file is rewritten with CRLF here: .gitattributes keeps every committed
// file LF, so the line ending that `normalise` must cope with is made at test time.
function copyOfFixture(): string {
  const root = mkdtempSync(path.join(tmpdir(), 'blogsite-provenance-'));
  tmpRoots.push(root);
  cpSync(fixture, root, { recursive: true });
  const notes = path.join(root, 'cache/demo/private-repo/89abcdef0123456789abcdef0123456789abcdef/notes.md');
  writeFileSync(notes, readFileSync(notes, 'utf8').replace(/\n/g, '\r\n'));
  return root;
}

function editFile(root: string, rel: string, edit: (text: string) => string): void {
  const file = path.join(root, rel);
  writeFileSync(file, edit(readFileSync(file, 'utf8')));
}

const fixtureCheck = (root: string, list: string[] = allow) =>
  check(articleIn(path.join(root, 'content'), 'traced'), { cacheDir: path.join(root, 'cache'), allow: list });

afterAll(() => tmpRoots.forEach((r) => rmSync(r, { recursive: true, force: true })));

describe('provenance', () => {
  it('quote found at pinned path', () => {
    const root = copyOfFixture();
    expect(readFileSync(path.join(root, 'cache/demo/private-repo/89abcdef0123456789abcdef0123456789abcdef/notes.md'), 'utf8')).toContain('\r\n');
    expect(fixtureCheck(root)).toEqual([]);
  });

  it('missing quote fails', () => {
    const root = copyOfFixture();
    editFile(root, 'content/writing/traced.mdx', (t) => t.replace('quote: lists 112 topics in 9 tracks', 'quote: lists 112 topics in 9 rows'));
    const problems = fixtureCheck(root);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('traced.mdx');
    expect(problems[0]).toContain('fact topics');
    expect(problems[0]).toContain('README.md');
    expect(problems[0]).toContain('0123456789abcdef0123456789abcdef01234567');
  });

  it('untraced numeral fails', () => {
    const root = copyOfFixture();
    editFile(root, 'content/writing/traced.mdx', (t) => `${t}\nIt took 42 runs.\n`);
    const problems = fixtureCheck(root);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('traced.mdx');
    expect(problems[0]).toContain('numeral 42 ');
  });

  it('allow-list passes identifiers', () => {
    const root = copyOfFixture();
    expect(fixtureCheck(root)).toEqual([]);
    const text = fixtureCheck(root, []).join('\n');
    for (const n of ['0', '4', '620']) expect(text).toContain(`numeral ${n} has no fact`);
    expect(text).not.toContain('numeral 1 '); // `bars_1m` is inline code, never scanned
  });

  it('no network in test', () => {
    const fetchSpy = vi.spyOn(globalThis, 'fetch');
    const root = copyOfFixture();
    expect(fixtureCheck(root)).toEqual([]);
    rmSync(path.join(root, 'cache/demo/private-repo'), { recursive: true });
    const problems = fixtureCheck(root);
    expect(problems).toHaveLength(1);
    expect(problems[0]).toContain('run node tests/provenance/fetch.ts');
    expect(problems[0]).toContain('demo/private-repo@89abcdef0123456789abcdef0123456789abcdef:notes.md');
    expect(fetchSpy).not.toHaveBeenCalled();
    for (const fn of Object.values(childProcess)) if (vi.isMockFunction(fn)) expect(fn).not.toHaveBeenCalled();
  });
});

describe('provenance helpers', () => {
  it('quoteCheckSkip: no cache directory skips with the fetch hint; a cache keeps the check', () => {
    const root = copyOfFixture();
    const traced = articleIn(path.join(root, 'content'), 'traced');
    const cache = path.join(root, 'cache');
    const hint = 'no cache: copy ledger/plans/e07/repos.local.json and run node tests/provenance/fetch.ts';
    expect(quoteCheckSkip(traced, path.join(root, 'absent'), false)).toContain(hint);
    expect(quoteCheckSkip(traced, cache, false)).toBeUndefined();
    expect(quoteCheckSkip(traced, cache, true)).toBeUndefined();
    rmSync(path.join(cache, 'demo/private-repo'), { recursive: true });
    expect(quoteCheckSkip(traced, cache, false)).toBeUndefined(); // a half-fetched cache on a local run is a real failure, not a skip
    expect(quoteCheckSkip(traced, cache, true)).toContain(hint); // CI has no private repos
  });

  it('normalise folds CRLF and whitespace runs, quoteFound honours the line range', () => {
    expect(normalise('  a\r\n b\t\t c  ')).toBe('a b c');
    const file = 'one\r\ntwo three\r\nfour\nfive\n';
    expect(quoteFound(file, 'two   three four')).toBe(true);
    expect(quoteFound(file, 'two three four', '2-3')).toBe(true);
    expect(quoteFound(file, 'two three', '3')).toBe(false); // two three is on line 2
    expect(quoteFound(file, 'five', '1-3')).toBe(false);
    expect(quoteFound(file, 'one', '0-2')).toBe(false); // lines count from 1
    expect(quoteFound(file, '   ')).toBe(false); // a blank quote proves nothing
  });

  it('cachePath is <cache>/<repo>/<ref>/<path>', () => {
    expect(cachePath('c', 'owner/name', 'abc1234', 'docs/a b.md')).toBe(path.join('c', 'owner', 'name', 'abc1234', 'docs', 'a b.md'));
  });

  it('numeralsIn counts prose, tables, links, headings and captions, never code', () => {
    const body = [
      '## Heading 7',
      '',
      'Costs 1,917 and 36.76 on 2026-11-08, then 8.59.',
      '',
      '| a | b |',
      '| - | - |',
      '| cell 11 | x |',
      '',
      'See [link 13](https://example.com/14) and `code 15`.',
      '',
      '```',
      'fence 16',
      '```',
      '',
      '<Figure caption="Caption 17" source="s:a/18.md"><img src="/a.webp" alt="alt 19" width="20" /></Figure>',
    ].join('\n');
    expect(numeralsIn(body, [])).toEqual(['7', '1,917', '36.76', '2026', '11', '08', '8.59', '11', '13', '17']);
    expect(numeralsIn('Built L0-L4 on a GTX 1650 and 3 nodes.', ['L0', 'L0-L4', 'GTX 1650'])).toEqual(['3']);
  });
});

const contentRoot = path.resolve(here, '../../content');
const articles = readCollection('writing', contentRoot).map((e) => articleIn(contentRoot, e.slug));
const skipped = articles.filter((a) => quoteCheckSkip(a, out));

// No article yet = no content tests (an empty suite would fail the file).
describe.skipIf(!articles.length)('provenance content', () => {
  // a hook, not module scope: the default reporter drops console output made before a test runs
  beforeAll(() => {
    if (skipped.length) console.warn(`provenance: quote checks skipped for ${skipped.length} of ${articles.length} articles (${quoteCheckSkip(skipped[0], out)})`);
  });
  for (const article of articles) {
    const slug = path.basename(article.file).replace(/\.mdx?$/, '');
    // shortcut: no cache (a fresh clone, or CI with private repos) skips the quote checks with a note; upgrade to per-article lock files if content is edited outside the E07 flow
    const skip = quoteCheckSkip(article, out);
    it.skipIf(!!skip)(`${slug}: every fact quote found at its pinned path${skip ? ` [skipped: ${skip}]` : ''}`, () => {
      expect(checkQuotes(article, out)).toEqual([]);
    });
    it(`${slug}: every prose numeral has a fact`, () => {
      expect(checkNumerals(article, allow)).toEqual([]);
    });
  }
});
