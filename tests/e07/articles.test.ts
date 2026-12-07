import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createProcessor } from '@mdx-js/mdx';
import remarkGfm from 'remark-gfm';
import { afterAll, describe, expect, it } from 'vitest';
import { contentRoot, readCollection } from '../../src/content/index';
import { articleSchema, type ArticleFrontmatter } from '../../src/content/schema/article';

// E07 #80: eight rules over every article in content/writing/. A rule is a plain function that returns problem
// strings naming the file and the rule; each is proven on one good fixture and one broken copy of it.

type Node = {
  type: string;
  name?: string | null;
  lang?: string | null;
  meta?: string | null;
  depth?: number;
  attributes?: { type: string; name?: string; value?: unknown }[];
  children?: Node[];
  position?: { start: { line: number } };
};
type Loaded = { file: string; slug: string; fm: ArticleFrontmatter; tree: Node };
type Rule = (a: Loaded) => string[];

const parser = createProcessor({ remarkPlugins: [remarkGfm] }); // same syntax as src/content/headings.ts

function loadAll(root: string): Loaded[] {
  return readCollection('writing', root).map((e) => {
    const parsed = articleSchema.safeParse(e.data);
    if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${e.file}: ${i.path.join('.')}: ${i.message}`).join('\n'));
    return { file: e.file, slug: e.slug, fm: parsed.data, tree: parser.parse(e.body) as unknown as Node };
  });
}

const problem = (a: Loaded, rule: string, text: string): string => `${a.file}: ${rule}: ${text}`;

// ---- rules (stubs until GREEN) ----
const r1: Rule = () => [];
const r2: Rule = () => [];
const r3: Rule = () => [];
const r4 = (_a: Loaded, _resultsDir: string | null): string[] => [];
const r5: Rule = () => [];
const r6: Rule = () => [];
const r7: Rule = () => [];
const r8: Rule = () => [];

// ---- fixtures ----
const fixtures = path.resolve(__dirname, '../fixtures/articles');
const goodRoot = path.join(fixtures, 'good');
const goodResults = path.join(fixtures, 'results');
const tmpRoots: string[] = [];

function tmp(prefix: string): string {
  const dir = mkdtempSync(path.join(tmpdir(), `blogsite-e07-${prefix}-`));
  tmpRoots.push(dir);
  return dir;
}

function copyOfGood(slug = 'uj1-fixture', edit: (text: string) => string = (t) => t): Loaded {
  const root = tmp('articles');
  cpSync(goodRoot, root, { recursive: true });
  const file = path.join(root, 'writing', 'uj1-fixture.mdx');
  writeFileSync(file, edit(readFileSync(file, 'utf8')));
  if (slug !== 'uj1-fixture') renameSync(file, path.join(root, 'writing', `${slug}.mdx`));
  return loadAll(root)[0];
}

const good = (): Loaded => loadAll(goodRoot)[0];
const withBody = (a: Loaded, body: string): Loaded => ({ ...a, tree: parser.parse(body) as unknown as Node });
const oneProblem = (found: string[], a: Loaded, rule: string): void => {
  expect(found).toHaveLength(1);
  expect(found[0]).toContain(a.file);
  expect(found[0]).toContain(rule);
};

afterAll(() => tmpRoots.forEach((r) => rmSync(r, { recursive: true, force: true })));

describe('articles', () => {
  it('sources carry visibility', () => {
    const a = good();
    expect(r1(a)).toEqual([]);
    const noVisibility = () => copyOfGood('uj1-fixture', (t) => t.replace(/^ {4}visibility: .*\n/gm, ''));
    expect(noVisibility).toThrow(/uj1-fixture\.mdx: sources\.0\.visibility/);
    oneProblem(r1({ ...a, fm: { ...a.fm, sources: [] } }), a, 'R1');
  });

  it('every piece names its repo file', () => {
    expect(r2(good())).toEqual([]);
    const noFenceSource = copyOfGood('uj1-fixture', (t) => t.replace(' source="patterns:streaming/bars.py#L1-L5"', ''));
    oneProblem(r2(noFenceSource), noFenceSource, 'R2');
    const noFigureSource = copyOfGood('uj1-fixture', (t) => t.replace('<Figure source="patterns:streaming/bars.py" ', '<Figure '));
    oneProblem(r2(noFigureSource), noFigureSource, 'R2');
    const typoId = copyOfGood('uj1-fixture', (t) => t.replace('<Figure source="patterns:', '<Figure source="sdee:'));
    oneProblem(r2(typoId), typoId, 'R2');
    const strayImage = copyOfGood('uj1-fixture', (t) => `${t}\n![a bar](/writing/x/bars.webp)\n`);
    oneProblem(r2(strayImage), strayImage, 'R2');
    const framedImage = copyOfGood('uj1-fixture', (t) => `${t}\n<Figure source="patterns:streaming/bars.py" caption="A bar."><img src="/writing/x/bars.webp" alt="A bar" width="10" height="10" /></Figure>\n`);
    expect(r2(framedImage)).toEqual([]);
    const noLangFence = copyOfGood('uj1-fixture', (t) => `${t}\n\`\`\` source="patterns:streaming/bars.py#L1-L2"\nx = 1\n\`\`\`\n`);
    expect(r2(noLangFence)).toEqual([]);
  });

  it('at least one concrete piece', () => {
    const a = good();
    expect(r3(a)).toEqual([]);
    const strip = (t: string) => t.replace(/^```[\s\S]*?^```$/gm, '').replace(/<Figure[\s\S]*?<\/Figure>/, '');
    const bare = copyOfGood('uj1-fixture', strip);
    oneProblem(r3(bare), bare, 'R3');
    const draft = copyOfGood('uj1-fixture', (t) => strip(t).replace('status: published', 'status: draft'));
    expect(r3(draft)).toEqual([]);
    const interactive = copyOfGood('uj1-fixture', (t) => `${strip(t)}\n<Interactive />\n`);
    expect(r3(interactive)).toEqual([]);
  });

  it('humanizer recorded', () => {
    const a = good();
    expect(r4(a, goodResults)).toEqual([]);
    const unhumanized = copyOfGood('uj1-fixture', (t) => t.replace(/^humanized: .*\n/m, ''));
    oneProblem(r4(unhumanized, goodResults), unhumanized, 'R4');
    oneProblem(r4(a, tmp('empty-results')), a, 'R4');
    expect(r4(a, null)).toEqual([]); // CI without a local results/ folder: the date half only
    const draft = copyOfGood('uj1-fixture', (t) => t.replace(/^humanized: .*\n/m, '').replace('status: published', 'status: draft'));
    expect(r4(draft, tmp('empty-results'))).toEqual([]);
  });

  it('L5 is called planned', () => {
    const a = good();
    expect(r5(a)).toEqual([]);
    const sold = copyOfGood('uj1-fixture', (t) => `${t}\nL5 moves it to AWS.\n`);
    oneProblem(r5(sold), sold, 'R5');
    const planned = copyOfGood('uj1-fixture', (t) => `${t}\nL5 on AWS is planned.\n`);
    expect(r5(planned)).toEqual([]);
    oneProblem(r5(withBody(a, '## AWS next\n')), a, 'R5');
    expect(r5(withBody(a, 'The `AWS` layer is planned, not built.\n'))).toEqual([]);
  });

  it('sections hold 3-6 paragraphs', () => {
    const a = good();
    expect(r6(a)).toEqual([]);
    const seven = copyOfGood('uj1-fixture', (t) => t.replace('### Reading the topic', 'Extra one.\n\nExtra two.\n\nExtra three.\n\n### Reading the topic'));
    oneProblem(r6(seven), seven, 'R6');
    const paras = (n: number) => Array.from({ length: n }, (_, i) => `Paragraph ${i + 1}.`).join('\n\n');
    oneProblem(r6(withBody(a, `## Two\n\n${paras(2)}\n`)), a, 'R6');
    for (const n of [3, 6]) expect(r6(withBody(a, `## Fine\n\n${paras(n)}\n`))).toEqual([]);
    oneProblem(r6(withBody(a, '## Only a list\n\n- one\n- two\n- three\n')), a, 'R6');
    expect(r6(withBody(a, `Before any heading.\n\n## Fine\n\n${paras(3)}\n\n#### Deeper\n\nStays in its h2.\n`))).toEqual([]);
  });

  it('each article draws only on its repo', () => {
    expect(r7(good())).toEqual([]); // not one of the four slugs
    const sdSources = (t: string) =>
      t
        .replace('series: pipelines', 'series: system-design-de')
        .replace(/ {2}- id: platform[\s\S]*?(?= {2}- id: patterns)/, '')
        .replaceAll('dhanush/pipeline-patterns', 'DhanushAnegondi/System-Design-DE');
    const sd = copyOfGood('system-design-for-data-engineers', sdSources);
    expect(r7(sd)).toEqual([]);
    const wrongLink = copyOfGood('system-design-for-data-engineers', (t) => sdSources(t).replace('https://github.com/DhanushAnegondi/', 'https://github.com/someone/'));
    oneProblem(r7(wrongLink), wrongLink, 'R7');
    const atlas = copyOfGood('data-modeling-atlas');
    const found = r7(atlas);
    expect(found.length).toBeGreaterThan(0);
    found.forEach((p) => expect(p).toContain(atlas.file));
    expect(found.join('\n')).toMatch(/series/);
    expect(found.join('\n')).toMatch(/visibility/);
  });

  it('headline fact is traced', () => {
    const a = good();
    expect(r8(a)).toEqual([]);
    const dropHeadline = (t: string) => t.replace(/^headline_fact:\n( {2}.*\n)+/m, '');
    const none = copyOfGood('uj1-fixture', dropHeadline);
    oneProblem(r8(none), none, 'R8');
    const draft = copyOfGood('uj1-fixture', (t) => dropHeadline(t).replace('status: published', 'status: draft'));
    oneProblem(r8(draft), draft, 'R8');
    const dangling = () => copyOfGood('uj1-fixture', (t) => t.replace('headline_fact:\n  id: bars-lines', 'headline_fact:\n  id: no-such-fact'));
    expect(dangling).toThrow(/uj1-fixture\.mdx: headline_fact\.id/);
  });
});

// An empty content/writing/ (before the first article merges) is a skipped suite: vitest fails a suite with no tests.
const root = contentRoot();
const slugs = existsSync(path.join(root, 'writing')) ? readdirSync(path.join(root, 'writing')).filter((n) => /\.mdx?$/.test(n)) : [];

describe.skipIf(slugs.length === 0)('articles content', () => {
  const resultsDir = process.env.RESULTS_DIR ?? 'results';
  // shortcut: results/ is local (allow-list), so CI checks the humanized date only; the fact-check step runs it locally with RESULTS_DIR
  const humanizerDir = process.env.CI && !existsSync(resultsDir) ? null : resultsDir;
  for (const name of slugs) {
    const slug = name.replace(/\.mdx?$/, '');
    it(slug, () => {
      const a = loadAll(root).find((x) => x.slug === slug)!;
      const found = [r1, r2, r3, (x: Loaded) => r4(x, humanizerDir), r5, r6, r7, r8].flatMap((rule) => rule(a));
      expect(found.join('\n')).toBe('');
    });
  }
});
