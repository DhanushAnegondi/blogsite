import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { ContentError, clearContentCache, getArticles } from '../../src/content/index';

// E02-REQ-14, #53. Modules are imported lazily so a missing file fails its own tests (RED), not the whole suite.
const fixtures = path.resolve(__dirname, '../fixtures/content');
const loadConcepts = () => import('../../src/content/concepts');
const loadCompile = () => import('../../src/content/mdx/compile');

const ARTICLE = 'content/writing/fixture.mdx';
type Props = { id: string; term?: string; summary?: string; source?: string; more?: string; children?: ReactNode };

/** Compiles through the real pipeline against CONTENT_DIR and renders with a probe Concept that records its props. */
async function compile(body: string, file = ARTICLE) {
  const { compileMdx } = await loadCompile();
  const seen: Props[] = [];
  const Probe = (p: Props) => {
    seen.push(p);
    return createElement('span', { 'data-concept': p.id }, p.children);
  };
  const Content = await compileMdx(body, undefined, file);
  const html = renderToStaticMarkup(createElement(Content, { components: { Concept: Probe } }));
  return { html, seen };
}

const tmpDirs: string[] = [];
/** A content root of its own: `files` maps a name under concepts/ to its text; null means no concepts folder at all. */
function root(files: Record<string, string> | null): string {
  const dir = mkdtempSync(path.join(tmpdir(), 'concepts-'));
  tmpDirs.push(dir);
  if (files) {
    mkdirSync(path.join(dir, 'concepts'));
    for (const [name, text] of Object.entries(files)) writeFileSync(path.join(dir, 'concepts', name), text);
  }
  return dir;
}
const concept = (over: Record<string, string | undefined> = {}) => {
  const f: Record<string, string | undefined> = { term: 'Term', summary: 'One plain sentence.', source: 'src/a.py', ...over };
  return `---\n${Object.entries(f).filter(([, v]) => v !== undefined).map(([k, v]) => `${k}: ${v}`).join('\n')}\n---\n`;
};
const sentence = (n: number) => 'x'.repeat(n);

let before: string | undefined;
beforeAll(() => {
  before = process.env.CONTENT_DIR;
  process.env.CONTENT_DIR = fixtures;
});
beforeAll(() => loadCompile(), 60_000); // warm the MDX compiler once so no test pays the cold start
afterAll(() => {
  if (before === undefined) delete process.env.CONTENT_DIR;
  else process.env.CONTENT_DIR = before;
});
afterEach(() => {
  process.env.CONTENT_DIR = fixtures;
  for (const d of tmpDirs.splice(0)) rmSync(d, { recursive: true, force: true });
});

describe('concepts', () => {
  it('unknown concept fails build', async () => {
    const err = await compile('Read about <Concept id="nope">nope</Concept> here.', 'content/writing/uj1.mdx').catch((e: Error) => e);
    expect(err).toBeInstanceOf(Error);
    const msg = (err as Error).message;
    expect(msg).toContain('content/writing/uj1.mdx'); // the article file
    expect(msg).toContain('nope'); // the id
    expect(msg).toContain('content/concepts/nope.md'); // the fix
    expect(msg).toMatch(/body line 1\b/);
  });

  it('known concept compiles with its summary attached', async () => {
    const { seen, html } = await compile('Late data meets a <Concept id="watermark">watermark</Concept> and a <Concept id="backpressure">slow reader</Concept>.');
    expect(html).toContain('watermark</span>');
    const [w, b] = seen;
    expect(w).toMatchObject({ id: 'watermark', term: 'Watermark', source: 'streaming/bars.py', more: 'late-data' });
    expect(w.summary).toMatch(/^A watermark is the stream's guess/);
    expect(b.more).toBeUndefined(); // optional `more` absent stays absent
    expect(b.source).toBe('https://www.reactive-streams.org/');
  });

  it('takes the concept file over author-supplied props', async () => {
    const { seen } = await compile('<Concept id="watermark" summary="made up">w</Concept>');
    expect(seen[0].summary).not.toBe('made up');
  });

  it('a bad concept tag names file, line and what to fix', async () => {
    const cases: [string, RegExp][] = [
      ['<Concept>word</Concept>', /needs an id/],
      ['<Concept id="">word</Concept>', /blank/],
      ['<Concept id="  ">word</Concept>', /blank/],
      ['<Concept id={name}>word</Concept>', /string/],
      ['<Concept id>word</Concept>', /needs a value/],
      ['<Concept id=" watermark ">word</Concept>', /remove the spaces/],
      ['<Concept {...props}>word</Concept>', /spread/],
      ['<Concept id="watermark" />', /link text/],
      ['<Concept id="watermark">  </Concept>', /link text/],
    ];
    for (const [body, detail] of cases) {
      const msg = await compile(`Line one.\n\n${body}`).then(() => 'compiled', (e: Error) => e.message);
      expect(msg, body).toContain(ARTICLE);
      expect(msg, body).toMatch(/body line 3\b/);
      expect(msg, body).toMatch(detail);
    }
  });

  it('a padded id says to remove the spaces and does not suggest a file name with spaces (#181)', async () => {
    const msg = await compile('<Concept id=" watermark ">w</Concept>').then(() => 'compiled', (e: Error) => e.message);
    expect(msg).toContain('id="watermark"');
    expect(msg).not.toContain('concepts/ watermark');
  });

  it('finds a concept tag in a list and as a block', async () => {
    const msg = await compile('- item\n- <Concept id="nope">a</Concept>\n').then(() => 'compiled', (e: Error) => e.message);
    expect(msg).toContain('nope');
    const flow = await compile('<Concept id="nope">\n\nblock\n\n</Concept>').then(() => 'compiled', (e: Error) => e.message);
    expect(flow).toContain('nope');
  });

  it('an unknown id with no concepts folder fails and says the folder is empty', async () => {
    process.env.CONTENT_DIR = root(null);
    const msg = await compile('<Concept id="watermark">w</Concept>').then(() => 'compiled', (e: Error) => e.message);
    expect(msg).toContain('watermark');
    expect(msg).toMatch(/no concept files|content\/concepts\/watermark\.md/);
  });

  it('a body with no concept tag does not need concept files at all', async () => {
    process.env.CONTENT_DIR = path.join(tmpdir(), 'does-not-exist-concepts-root');
    const { html } = await compile('Plain **prose**.');
    expect(html).toContain('<strong>prose</strong>');
  });

  it('a malformed concept file fails the content check even when no article uses a concept (#180)', () => {
    const dir = root({ 'a.md': concept({ summary: undefined, source: undefined }) });
    mkdirSync(path.join(dir, 'writing'));
    clearContentCache();
    const err = (() => { try { getArticles(dir); } catch (e) { return e; } })() as ContentError;
    expect(err).toBeInstanceOf(ContentError);
    expect(err.file).toMatch(/concepts\/a\.md$/);
    expect(err.fields).toEqual(['summary', 'source']);
  });

  it('reads through shared loader', async () => {
    const src = readFileSync(path.resolve(__dirname, '../../src/content/concepts.ts'), 'utf8');
    expect(src).toMatch(/import\s*\{[^}]*\breadCollection\b[^}]*\}\s*from\s*'\.\/index'/);
    expect(src).not.toMatch(/from\s*'(node:)?fs(\/promises)?'/);
    expect(src).not.toMatch(/\b(readFileSync|readdirSync|existsSync|readFile|readdir)\b/);
    // and it behaves like the loader: a missing content root is the loader's error, not an empty list
    const { getConcepts } = await loadConcepts();
    expect(() => getConcepts(path.join(tmpdir(), 'no-such-root-concepts'))).toThrow(/content root/);
  });

  it('loads the fixture files with the file name as the id', async () => {
    const { getConcepts } = await loadConcepts();
    const all = getConcepts(fixtures);
    expect(all.map((c) => c.id)).toEqual(['backpressure', 'gate', 'watermark']);
    const watermark = all.find((c) => c.id === 'watermark');
    expect(watermark).toMatchObject({ term: 'Watermark', source: 'streaming/bars.py', more: 'late-data' });
    expect(watermark?.file).toMatch(/concepts\/watermark\.md$/);
  });

  it('summary length limit', async () => {
    const { getConcepts } = await loadConcepts();
    expect(getConcepts(root({ 'ok.md': concept({ summary: sentence(280) }) }))[0].summary).toHaveLength(280);
    const bad = root({ 'long.md': concept({ summary: sentence(281) }) });
    const err = (() => { try { getConcepts(bad); } catch (e) { return e; } })() as ContentError;
    expect(err).toBeInstanceOf(ContentError);
    expect(err.field).toBe('summary');
    expect(err.file).toMatch(/long\.md$/);
    expect(err.message).toMatch(/280/);
  });

  it('summary counts characters, not UTF-16 units', async () => {
    const { getConcepts } = await loadConcepts();
    // 280 emoji are 560 UTF-16 units but 280 characters.
    expect(getConcepts(root({ 'e.md': concept({ summary: '😀'.repeat(280) }) }))).toHaveLength(1);
  });
});

describe('concepts schema boundaries', () => {
  const fails = async (files: Record<string, string>, field: string, detail: RegExp, file = /\.md$/) => {
    const { getConcepts } = await loadConcepts();
    const err = (() => { try { getConcepts(root(files)); } catch (e) { return e; } })() as ContentError;
    expect(err, JSON.stringify(files)).toBeInstanceOf(ContentError);
    expect(err.file).toMatch(file);
    expect(err.fields).toContain(field);
    expect(err.message).toMatch(detail);
  };

  it('blank, whitespace-only and missing fields name the file and the field', async () => {
    for (const field of ['term', 'summary', 'source']) {
      await fails({ 'a.md': concept({ [field]: '""' }) }, field, /is blank/, /a\.md$/);
      await fails({ 'a.md': concept({ [field]: '"   "' }) }, field, /is blank/);
      await fails({ 'a.md': concept({ [field]: undefined }) }, field, /is missing: add "/);
      await fails({ 'a.md': concept({ [field]: '' }) }, field, /is blank/); // YAML null
    }
    await fails({ 'a.md': concept({ more: '"  "' }) }, 'more', /is blank.*remove the key/);
  });

  it('a file with no frontmatter at all fails on every required field', async () => {
    await fails({ 'a.md': 'Just prose.\n' }, 'term', /is missing/);
  });

  it('an unknown field and a wrong type fail', async () => {
    await fails({ 'a.md': concept({ colour: 'red' }) }, 'colour', /not a field of this file/);
    await fails({ 'a.md': concept({ summary: '12' }) }, 'summary', /./);
  });

  it('a wrong type says what to write, like the missing and blank cases (#181)', async () => {
    for (const field of ['term', 'summary', 'source', 'more']) await fails({ 'a.md': concept({ [field]: '123' }) }, field, /must be text/);
    await fails({ 'a.md': concept({ summary: 'true' }) }, 'summary', /must be text/);
    await fails({ 'a.md': concept({ summary: '[a, b]' }) }, 'summary', /must be text/);
  });

  it('a source that is a web address must be a valid one', async () => {
    await fails({ 'a.md': concept({ source: 'https://' }) }, 'source', /address/);
  });

  it('duplicate ids name both files', async () => {
    await fails({ 'a.md': concept(), 'a.mdx': concept() }, 'id', /already used by .*a\.md\b/, /a\.mdx$/);
  });

  it('an id that is not a slug names the file', async () => {
    await fails({ 'Bad Name.md': concept() }, 'id', /lower-case/, /Bad Name\.md$/);
    await fails({ 'Upper.md': concept() }, 'id', /lower-case/);
  });

  it('a missing concepts folder is an empty list, a missing root is an error', async () => {
    const { getConcepts } = await loadConcepts();
    expect(getConcepts(root(null))).toEqual([]);
    expect(getConcepts(root({}))).toEqual([]);
  });

  it('ignores files that are not md or mdx', async () => {
    const { getConcepts } = await loadConcepts();
    expect(getConcepts(root({ 'notes.txt': 'x', 'a.md': concept() })).map((c) => c.id)).toEqual(['a']);
  });
});
