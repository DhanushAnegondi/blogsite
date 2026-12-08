import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { createProcessor } from '@mdx-js/mdx';
import { toString } from 'mdast-util-to-string';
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

// ---- rules ----
const isJsx = (n: Node, name?: string): boolean => (n.type === 'mdxJsxFlowElement' || n.type === 'mdxJsxTextElement') && (name === undefined || n.name === name);
const attr = (n: Node, name: string): unknown => n.attributes?.find((x) => x.type === 'mdxJsxAttribute' && x.name === name)?.value;
const line = (n: Node): string => `body line ${n.position?.start.line ?? '?'}`;
const textOf = (n: Node): string => toString(n as Parameters<typeof toString>[0]);

function walk(node: Node, fn: (n: Node, ancestors: Node[]) => void, ancestors: Node[] = []): void {
  fn(node, ancestors);
  node.children?.forEach((c) => walk(c, fn, [...ancestors, node]));
}

// R1 (REQ-01): at least one source. A source without `visibility` already fails articleSchema.
const r1: Rule = (a) => (a.fm.sources.length ? [] : [problem(a, 'R1', 'sources is empty: list the repo the article draws on, with visibility')]);

// R2 (REQ-05): every fence, Figure and Diagram names `<source id>:<path>` of one of the article's sources; every image sits in a Figure.
const SOURCE = /^([^:\s"']+):\S+$/;
const r2: Rule = (a) => {
  const ids = new Set(a.fm.sources.map((s) => s.id));
  const out: string[] = [];
  const check = (what: string, n: Node, value: unknown): void => {
    const m = typeof value === 'string' ? SOURCE.exec(value) : null;
    if (!m) out.push(problem(a, 'R2', `${what} (${line(n)}) has no source="<source id>:<path>"`));
    else if (!ids.has(m[1])) out.push(problem(a, 'R2', `${what} (${line(n)}) names source id "${m[1]}", which is not in sources`));
  };
  walk(a.tree, (n, up) => {
    if (n.type === 'code') {
      // `remark-code-morph` reads a first word that holds "=" as meta, so lang and meta are read together
      check('code fence', n, /\bsource=["']?([^"'\s]+)/.exec(`${n.lang ?? ''} ${n.meta ?? ''}`)?.[1]);
    } else if (isJsx(n, 'Figure') || isJsx(n, 'Diagram')) {
      check(n.name!, n, attr(n, 'source'));
    } else if ((n.type === 'image' || isJsx(n, 'img')) && !up.some((u) => isJsx(u, 'Figure'))) {
      out.push(problem(a, 'R2', `image (${line(n)}) is outside a Figure, so it names no repo file`));
    }
  });
  return out;
};

// R3 (REQ-12): a published article holds a code fence, Figure, Diagram or Interactive. Drafts are exempt (D8).
const r3: Rule = (a) => {
  if (a.fm.status !== 'published') return [];
  let found = false;
  walk(a.tree, (n) => {
    found ||= n.type === 'code' || isJsx(n, 'Figure') || isJsx(n, 'Diagram') || isJsx(n, 'Interactive');
  });
  return found ? [] : [problem(a, 'R3', 'no code fence, Figure, Diagram or Interactive: add one piece that comes from the repo')];
};

// R4 (REQ-04): a published article has `humanized` and a log at <resultsDir>/<sprint>/humanizer/<slug>.md; null skips the log.
const r4 = (a: Loaded, resultsDir: string | null): string[] => {
  if (a.fm.status !== 'published') return [];
  const out: string[] = [];
  if (!a.fm.humanized) out.push(problem(a, 'R4', 'published without a `humanized` date'));
  const logged = resultsDir !== null && existsSync(resultsDir) && readdirSync(resultsDir).some((d) => existsSync(path.join(resultsDir, d, 'humanizer', `${a.slug}.md`)));
  if (resultsDir !== null && !logged) out.push(problem(a, 'R4', `no humanizer log: expected ${resultsDir}/<sprint>/humanizer/${a.slug}.md`));
  return out;
};

// R5 (REQ-09): L5 and AWS are planned, not built, so a paragraph or heading that names either says "planned".
const r5: Rule = (a) => {
  const out: string[] = [];
  walk(a.tree, (n) => {
    if (n.type !== 'paragraph' && n.type !== 'heading') return;
    const text = textOf(n);
    if (/\b(L5|AWS)\b/.test(text) && !/\bplanned\b/i.test(text)) out.push(problem(a, 'R5', `${line(n)} mentions L5 or AWS without "planned": "${text.slice(0, 60)}"`));
  });
  return out;
};

// R6 (REQ-14): a section runs from an h2 or h3 to the next one and holds 3-6 root-level paragraphs.
const r6: Rule = (a) => {
  const sections: { heading: Node; paragraphs: number }[] = [];
  for (const n of a.tree.children ?? []) {
    if (n.type === 'heading' && (n.depth === 2 || n.depth === 3)) sections.push({ heading: n, paragraphs: 0 });
    else if (n.type === 'paragraph' && sections.length) sections.at(-1)!.paragraphs++;
  }
  return sections
    .filter((s) => s.paragraphs < 3 || s.paragraphs > 6)
    .map((s) => problem(a, 'R6', `section "${textOf(s.heading)}" (${line(s.heading)}) holds ${s.paragraphs} paragraphs, expected 3-6`));
};

// R7 (REQ-06/07/08/10/11): the four E07 articles draw only on their own repo (contract table, ledger/plans/e07/order.md).
const CONTRACT: Record<string, { series: string; repo: string; visibility: 'public' | 'private' }> = {
  'system-design-for-data-engineers': { series: 'system-design-de', repo: 'DhanushAnegondi/System-Design-DE', visibility: 'public' },
  'data-modeling-atlas': { series: 'data-modeling-atlas', repo: 'DhanushAnegondi/data-modeling-atlas', visibility: 'private' },
  'coinbase-streaming-platform': { series: 'streaming-platform', repo: 'DhanushAnegondi/streaming-platform', visibility: 'private' },
  'attention-rebuilt': { series: 'research-notes', repo: 'research_papers/attention', visibility: 'private' },
};
const r7: Rule = (a) => {
  const c = CONTRACT[a.slug];
  if (!c) return [];
  const out: string[] = [];
  if (a.fm.series !== c.series) out.push(problem(a, 'R7', `series is "${a.fm.series}", expected "${c.series}"`));
  a.fm.sources.forEach((s) => {
    if (s.repo !== c.repo) out.push(problem(a, 'R7', `source "${s.id}" repo is "${s.repo}", expected "${c.repo}"`));
    if (s.visibility !== c.visibility) out.push(problem(a, 'R7', `source "${s.id}" visibility is "${s.visibility}", expected "${c.visibility}"`));
    else if (c.visibility === 'public' && !s.url?.startsWith(`https://github.com/${c.repo}/`)) out.push(problem(a, 'R7', `public source "${s.id}" url must start with https://github.com/${c.repo}/`));
  });
  return out;
};

// R8 (REQ-15): `headline_fact` is present, drafts too. One naming no fact already fails articleSchema.
const r8: Rule = (a) => (a.fm.headline_fact ? [] : [problem(a, 'R8', '`headline_fact` is missing: name the fact whose number the index row shows')]);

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

// Fix round #86: REPRODUCTION.md lists two partial claims (C09, C11), so the piece must not call label smoothing "the partial one".
describe.skipIf(!slugs.includes('attention-rebuilt.mdx'))('attention-rebuilt partial count', () => {
  it('does not call one claim "the partial one" while two are partial', () => {
    const text = readFileSync(path.join(root, 'writing', 'attention-rebuilt.mdx'), 'utf8');
    expect(text).toMatch(/2 partially reproduced/);
    expect(text).not.toMatch(/\bthe partial one\b/i);
  });
});

// Polish3 W4 (#260 #266 #265): three readings in attention-rebuilt and its concept card that mislead.
describe.skipIf(!slugs.includes('attention-rebuilt.mdx'))('attention-rebuilt wording', () => {
  const body = () => readFileSync(path.join(root, 'writing', 'attention-rebuilt.mdx'), 'utf8').split(/^---$/m).slice(2).join('---');
  const paragraphWith = (needle: string): string => {
    const found = body().split(/\n\s*\n/).find((p) => p.includes(needle));
    if (!found) throw new Error(`no paragraph contains "${needle}"`);
    return found;
  };

  it('names the config behind the parameter counts, so 63.08M does not contradict the trained 10M', () => {
    expect(paragraphWith('63.08M')).toMatch(/built at the paper's base and big sizes/);
  });

  it('names Multi30k beside the dropout and label-smoothing BLEU numbers', () => {
    expect(paragraphWith('32.63')).toContain('Multi30k');
    expect(paragraphWith('33.85')).toContain('Multi30k');
  });

  it('says the 35.34 baseline is the seed 0 run, in the lead and beside the 35.52 mean for 8 heads', () => {
    expect(paragraphWith('fell from 35.34')).toMatch(/seed 0/);
    const heads = paragraphWith('35.52');
    expect(heads).toMatch(/seed 0/);
    expect(heads).toMatch(/mean/);
  });

  it('the scaled-dot-product card says a saturated softmax passes almost no gradient, not that the unscaled one passes none', () => {
    const card = readFileSync(path.join(root, 'concepts', 'scaled-dot-product.md'), 'utf8');
    expect(card).toMatch(/saturated softmax passes almost no gradient/);
    expect(card).not.toMatch(/and the softmax passes no gradient/);
  });

  // Polish4 (#277): article-style rule 4 allows 1 to 4 sentences per paragraph.
  it('the lead paragraph has at most 4 sentences and still says seed 0', () => {
    const lead = body().trim().split(/\n\s*\n/)[0];
    expect(lead.split(/(?<=[.?!])\s+(?=[A-Z])/).length).toBeLessThanOrEqual(4);
    expect(lead).toMatch(/seed 0/);
  });
});

// Polish4 (#276): the W1 sentences of the system design article, after the humanizer pass.
describe.skipIf(!slugs.includes('system-design-for-data-engineers.mdx'))('system-design-for-data-engineers wording', () => {
  const body = () => readFileSync(path.join(root, 'writing', 'system-design-for-data-engineers.mdx'), 'utf8').split(/^---$/m).slice(2).join('---');
  const paragraphWith = (needle: string): string => {
    const found = body().split(/\n\s*\n/).find((p) => p.includes(needle));
    if (!found) throw new Error(`no paragraph contains "${needle}"`);
    return found;
  };

  it('the backfill inputs read as assumed or guessed without "assumed" three times in two paragraphs, and the hours read as an estimate', () => {
    const sizing = `${paragraphWith('365,000,000')}\n${paragraphWith('20.3')}`;
    expect(sizing.match(/\bassumed\b/g) ?? []).toHaveLength(0);
    expect(paragraphWith('365,000,000')).toMatch(/\bassumes\b/);
    expect(paragraphWith('43.8')).toMatch(/before old snapshots and small-file overhead/);
    expect(paragraphWith('20.3')).toMatch(/\bguess\b/);
    expect(paragraphWith('20.3')).toMatch(/\bestimate\b/);
  });

  it('the review paragraph says "every batch from 10 to 37" once', () => {
    const reviews = paragraphWith('claim sheet checks');
    expect(reviews.match(/every batch from 10 to 37/g) ?? []).toHaveLength(1);
    expect(reviews).toMatch(/7 to 15 must-fix items per sheet in batches 31 to 37/);
  });
});
