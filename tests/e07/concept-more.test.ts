import path from 'node:path';
import { createProcessor } from '@mdx-js/mdx';
import remarkGfm from 'remark-gfm';
import { describe, expect, it } from 'vitest';
import { deriveFromBody } from '../../src/content/headings';
import { readCollection } from '../../src/content/index';

// Polish 4 #311: a concept's `more:` is the anchor of its card's "Read more" link, so it must resolve in every article that uses the concept.
type Node = { type: string; name?: string | null; attributes?: { type: string; name?: string; value?: unknown }[]; children?: Node[] };
type ConceptFile = { file: string; id: string; more?: string };
type ArticleFile = { file: string; body: string };

const parser = createProcessor({ remarkPlugins: [remarkGfm] }); // same syntax as src/content/headings.ts

function jsxIds(node: Node, name: string, out: string[] = []): string[] {
  const id = node.attributes?.find((a) => a.type === 'mdxJsxAttribute' && a.name === 'id')?.value;
  if (node.name === name && typeof id === 'string') out.push(id);
  node.children?.forEach((c) => jsxIds(c, name, out));
  return out;
}

const targets = (a: ArticleFile): Set<string> =>
  new Set([...deriveFromBody(a.body).headings.map((h) => h.id), ...jsxIds(parser.parse(a.body) as unknown as Node, 'Inspect')]);

/** One problem string per concept with `more:` that is unused, or that names an id missing from an article that uses it. */
export function moreProblems(concepts: ConceptFile[], articles: ArticleFile[]): string[] {
  const out: string[] = [];
  for (const c of concepts.filter((x) => x.more)) {
    const users = articles.filter((a) => jsxIds(parser.parse(a.body) as unknown as Node, 'Concept').includes(c.id));
    if (!users.length) out.push(`${c.file}: more: "${c.more}" but no article uses <Concept id="${c.id}">`);
    for (const a of users) if (!targets(a).has(c.more!)) out.push(`${c.file}: more: "${c.more}" is not a heading or Inspect id in ${a.file}`);
  }
  return out;
}

const root = path.resolve(__dirname, '../../content');
const concepts: ConceptFile[] = readCollection('concepts', root).map((e) => ({ file: e.file, id: e.slug, more: (e.data as { more?: string }).more }));
const articles: ArticleFile[] = readCollection('writing', root).map((e) => ({ file: e.file, body: e.body }));

describe('concept more: anchors', () => {
  it('at least one shipped concept has more: (UJ-2 needs a Read more to run against)', () => {
    expect(concepts.filter((c) => c.more).length).toBeGreaterThanOrEqual(1);
  });

  it('every more: resolves to a heading or Inspect id in every article that uses the concept', () => {
    expect(moreProblems(concepts, articles)).toEqual([]);
  });

  it('a shipped more: names a heading after the concept section that is not the article last heading', () => {
    const withMore = concepts.filter((c) => c.more);
    expect(withMore.length).toBeGreaterThanOrEqual(1);
    for (const c of withMore) {
      const a = articles.find((x) => jsxIds(parser.parse(x.body) as unknown as Node, 'Concept').includes(c.id))!;
      const headings = deriveFromBody(a.body).headings;
      const lines = a.body.split(/\r?\n/);
      const tag = lines.findIndex((l) => l.includes(`<Concept id="${c.id}"`));
      const sectionIdx = headings.filter((h) => lines.findIndex((l) => l.replace(/^#+\s+/, '') === h.text && /^#/.test(l)) < tag).length - 1;
      const at = headings.findIndex((h) => h.id === c.more);
      expect(at, `${c.file} ${c.more}`).toBeGreaterThan(sectionIdx);
      expect(at, `${c.file} ${c.more} is the last heading`).toBeLessThan(headings.length - 1);
    }
  });

  describe('moreProblems on fixtures', () => {
    const art = (file: string, concept: boolean, extra = ''): ArticleFile => ({
      file,
      body: `## One\n\n${concept ? '<Concept id="grain">grain</Concept>' : 'text'}\n\n## Two\n\n${extra}\n`,
    });
    const c = (more: string): ConceptFile => ({ file: 'content/concepts/grain.md', id: 'grain', more });

    it('accepts a heading id and an Inspect id', () => {
      expect(moreProblems([c('two')], [art('a.mdx', true)])).toEqual([]);
      expect(moreProblems([c('deep')], [art('a.mdx', true, '<Inspect id="deep" title="t">x</Inspect>')])).toEqual([]);
    });

    it('names a missing id (mutation: point more: at an id the article lacks)', () => {
      expect(moreProblems([c('missing')], [art('a.mdx', true)])).toEqual(['content/concepts/grain.md: more: "missing" is not a heading or Inspect id in a.mdx']);
    });

    it('names the second article when the concept is reused where the id is missing', () => {
      const two = [art('a.mdx', true), { file: 'b.mdx', body: '## Other\n\n<Concept id="grain">grain</Concept>\n' }];
      expect(moreProblems([c('two')], two)).toEqual(['content/concepts/grain.md: more: "two" is not a heading or Inspect id in b.mdx']);
    });

    it('flags a more: on a concept no article uses', () => {
      expect(moreProblems([c('two')], [art('a.mdx', false)])).toHaveLength(1);
    });
  });
});
