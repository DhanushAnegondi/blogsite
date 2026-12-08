import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { ContentError, clearContentCache, getArticles } from '../../src/content/index';
import { deriveFromBody } from '../../src/content/headings';
import { readMinutes } from '../../src/content/readtime';
import { slugifyHeadings } from '../../src/content/slug';

const fixtures = path.resolve(__dirname, '../fixtures');
const mdx = (name: string) => readFileSync(path.join(fixtures, 'mdx', name), 'utf8');
const words = (n: number) => Array.from({ length: n }, (_, i) => `word${i}`).join(' ');

const tmpRoots: string[] = [];
beforeEach(() => clearContentCache());
afterAll(() => tmpRoots.forEach((r) => rmSync(r, { recursive: true, force: true })));

describe('derived', () => {
  it('headings and prose text', () => {
    const d = deriveFromBody(mdx('derived-sample.mdx'));
    expect(d.headings).toEqual([
      { depth: 2, id: 'first-section', text: 'First section', line: 1 }, // after the lead paragraph
      { depth: 3, id: 'sub-section', text: 'Sub section', line: 3 }, // the fenced code between has no prose line
    ]);
    // Prose: lead paragraph (inline code kept, it is read in the sentence), both headings, both paragraphs, 4 table cells.
    expect(d.proseText).toContain('Lead paragraph with inlineCall() kept in the prose.');
    expect(d.proseText).toContain('Alpha beta gamma.');
    expect(d.proseText).toContain('cell');
    // Not prose: fenced code, the ESM export, the JSX comment, image alt text.
    for (const gone of ['secret_code_word', 'do not count me', 'esm is not prose', 'a comment', 'alt text', 'python']) {
      expect(d.proseText).not.toContain(gone);
    }
    // 8 (lead) + 2 + 3 + 2 + 2 + 4 (table), counted by hand from the fixture.
    expect(d.wordCount).toBe(21);
  });

  it('lists h2 and h3 only, from every nesting level', () => {
    const d = deriveFromBody(mdx('tricky-headings.mdx'));
    expect(d.headings.every((h) => h.depth === 2 || h.depth === 3)).toBe(true);
    const texts = d.headings.map((h) => h.text);
    expect(texts).not.toContain('Title h1 is not listed');
    expect(texts).not.toContain('h4 is not listed');
    expect(texts).not.toContain('not a heading, inside a fence');
    expect(texts).toContain('Heading inside a quote');
    expect(texts).toContain('Heading inside Inspect');
    expect(texts).toContain('Setext heading');
    expect(texts).toContain('The getArticles() call'); // inline code text, no backticks
    expect(texts).toContain('Bold and emphasis with a link'); // formatting stripped
  });

  it('a body with no headings or prose derives empty fields', () => {
    expect(deriveFromBody('')).toEqual({ headings: [], proseText: '', wordCount: 0 });
  });

  it('read time is ceil(words/200), min 1', () => {
    expect(readMinutes(1100)).toBe(6);
    expect(readMinutes(0)).toBe(1);
    expect(readMinutes(199)).toBe(1);
    expect(readMinutes(200)).toBe(1);
    expect(readMinutes(201)).toBe(2);
    // Same numbers through the real parse.
    expect(readMinutes(deriveFromBody(words(1100)).wordCount)).toBe(6);
    expect(readMinutes(deriveFromBody('').wordCount)).toBe(1);
    expect(readMinutes(deriveFromBody(words(199)).wordCount)).toBe(1);
  });

  it('ids stable and unique', () => {
    const body = mdx('tricky-headings.mdx');
    const a = deriveFromBody(body).headings.map((h) => h.id);
    const b = deriveFromBody(body).headings.map((h) => h.id);
    expect(a).toEqual(b);
    expect(new Set(a).size).toBe(a.length);
    expect(a.every((id) => id.length > 0)).toBe(true);
    // The three "Setup" headings, then a fourth after other headings.
    expect(a.filter((id) => /^setup(-\d+)?$/.test(id))).toEqual(['setup', 'setup-1', 'setup-2', 'setup-3']);
  });

  it('slugs follow GitHub rules for punctuation, inline code and non-ASCII', () => {
    expect(slugifyHeadings(["What's new? (v2.0)", 'The getArticles() call', 'Café & Crème', '日本語 の 見出し', '1. Numbers first', '???', '!!!'])).toEqual([
      'whats-new-v20',
      'the-getarticles-call',
      'café--crème',
      '日本語-の-見出し',
      '1-numbers-first',
      'section',
      'section-1',
    ]);
  });

  it('the loader returns the derived fields on each Article', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'blogsite-derived-'));
    tmpRoots.push(root);
    cpSync(path.join(fixtures, 'content'), root, { recursive: true });
    const file = path.join(root, 'writing/first-post.mdx');
    const text = readFileSync(file, 'utf8').replace('Body of First post.', `## One\n\n${words(250)}\n\n### Two\n\nEnd.`);
    writeFileSync(file, text);
    const first = getArticles(root).find((a) => a.slug === 'first-post')!;
    expect(first.headings).toEqual([
      { depth: 2, id: 'one', text: 'One', line: 0 },
      { depth: 3, id: 'two', text: 'Two', line: 2 },
    ]);
    expect(first.wordCount).toBe(1 + 250 + 1 + 1); // "One", 250 words, "Two", "End."
    expect(first.readMinutes).toBe(2);
    expect(first.proseText).toContain('word249');
    const other = getArticles(root).find((a) => a.slug === 'second-post')!;
    expect(other.headings).toEqual([]);
    expect(other.readMinutes).toBe(1);
  });

  it('a body that is not valid MDX fails the build with file and field', () => {
    const root = mkdtempSync(path.join(tmpdir(), 'blogsite-derived-'));
    tmpRoots.push(root);
    cpSync(path.join(fixtures, 'content'), root, { recursive: true });
    const file = path.join(root, 'writing/first-post.mdx');
    writeFileSync(file, readFileSync(file, 'utf8').replace('Body of First post.', '<Inspect title="never closed">'));
    try {
      getArticles(root);
      throw new Error('expected the loader to throw');
    } catch (e) {
      expect(e).toBeInstanceOf(ContentError);
      expect(e).toMatchObject({ field: 'body' });
      expect((e as ContentError).file).toMatch(/writing\/first-post\.mdx$/);
    }
  });
});
