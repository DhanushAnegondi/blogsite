import path from 'node:path';
import type { Root, RootContent } from 'mdast';
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createProcessor } from '@mdx-js/mdx';
import remarkGfm from 'remark-gfm';
import { clearContentCache, getArticles, getSeries, type Article } from '../../src/content/index';

// E02-REQ-01/02/17/18/19 and AC-1, AC-2, AC-7 of #47. The page module is imported lazily inside each test so a missing
// file fails its own tests (RED) instead of the whole suite at load.
const fixtures = path.resolve(__dirname, '../fixtures/content');
const plain = (html: string) => html.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, '');
const loadPage = () => import('../../app/writing/[slug]/page');
const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

async function renderPage(slug: string): Promise<string> {
  const { default: ArticlePage } = await loadPage();
  return renderToStaticMarkup((await ArticlePage(params(slug))) as ReactElement);
}

const fixture = (): Article => getArticles(fixtures).find((a) => a.slug === 'uj1-fixture')!;
const headingIds = (html: string): string[] => [...html.matchAll(/<h[23] id="([^"]*)"/g)].map((m) => m[1]);

let before: string | undefined;
beforeAll(() => {
  before = process.env.CONTENT_DIR;
  process.env.CONTENT_DIR = fixtures;
});
// The first import pulls in the MDX compiler and React; warm it once so no test pays the cold start against its timeout.
beforeAll(() => loadPage(), 60_000);
afterAll(() => {
  if (before === undefined) delete process.env.CONTENT_DIR;
  else process.env.CONTENT_DIR = before;
});
beforeEach(() => clearContentCache());

describe('article route', () => {
  it('static params equal published slugs', async () => {
    const { generateStaticParams, dynamicParams } = await loadPage();
    const published = getArticles(fixtures).map((a) => ({ slug: a.slug }));
    expect(await generateStaticParams()).toEqual(published);
    expect(published.map((p) => p.slug)).toContain('uj1-fixture');
    expect(published.map((p) => p.slug)).not.toContain('wip-draft'); // draft
    expect(published.map((p) => p.slug)).not.toContain('not-humanized'); // published, never humanized (INV-15)
    expect(dynamicParams).toBe(false); // an unknown slug is a 404, never rendered on request (AD-1)
  });

  it.each(['nope', 'wip-draft', 'not-humanized'])('slug "%s" calls notFound()', async (slug) => {
    const { default: ArticlePage } = await loadPage();
    await expect(ArticlePage(params(slug))).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
  });

  it('heading ids are stable', async () => {
    const first = headingIds(await renderPage('uj1-fixture'));
    clearContentCache(); // a second build: fresh load, fresh compile
    const second = headingIds(await renderPage('uj1-fixture'));
    expect(first).toEqual(second);
    expect(first).toEqual(fixture().headings.map((h) => h.id)); // the loader's ids, so anchors and search agree (AD-4)
    expect(first).toEqual(['getting-trades-in', 'reading-the-topic', 'quality-gates', 'what-a-gate-checks', 'what-broke', 'what-i-would-change']);
  });

  it('renders the title, the meta line, the body and a fixed-size cover', async () => {
    const html = await renderPage('uj1-fixture');
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(plain(html.match(/<h1[^>]*>.*?<\/h1>/)![0])).toBe('Streaming trades through one laptop'); // words are spans (#52)
    expect(plain(html)).toContain('Live trades into Kafka and Spark on one machine'); // summary
    // Series title, date and read time from the word count (1,100-word fixture: 6 min, AD-5).
    expect(html.replace(/<[^>]+>/g, '')).toContain('Pipelines · 21 Nov 2026 · 6 min read');
    expect(html).toMatch(/<time datetime="2026-11-21">/i);
    expect(html).toMatch(/data-article-body/);
    // Both cover boxes carry their final size before the image loads (E02-REQ-18): 180x225 header, 96x120 phone.
    expect(html).toMatch(/aria-label="Cover for Streaming trades through one laptop"[^>]*style="width:180px;height:225px"/);
    expect(html).toMatch(/aria-label="Cover for Streaming trades through one laptop"[^>]*style="width:96px;height:120px"/);
  });

  it('lists the sources from the frontmatter; a private repo is named with no link (INV-18)', async () => {
    const html = await renderPage('uj1-fixture');
    const list = html.match(/<section aria-label="Sources"[\s\S]*?<\/section>/)?.[0] ?? '';
    const items = [...list.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)].map((m) => m[1]);
    expect(items).toHaveLength(fixture().sources.length);
    const [priv, pub] = items;
    expect(priv).toContain('dhanush/streaming-platform');
    expect(priv).toContain('private repo');
    expect(priv).not.toMatch(/<a\b|href=/);
    expect(pub).toContain('href="https://github.com/dhanush/pipeline-patterns/blob/0a1b2c3/streaming/bars.py"');
    expect(pub).toContain('0a1b2c3'); // the pinned commit, short
  });

  it('an Article without sources renders no source list', async () => {
    const { default: SourceList } = await import('../../src/components/article/source-list');
    expect(renderToStaticMarkup(createElement(SourceList, { sources: [] }))).toBe('');
  });

  it('reading-aid stubs exported', async () => {
    const article = fixture();
    const series = getSeries(fixtures);
    const articles = getArticles(fixtures);
    const [{ default: Toc }, { default: ProgressBar }, { default: Dock }, { default: Breadcrumbs }, { default: Title }, { default: EndCard }] =
      await Promise.all([
        import('../../src/components/article/toc'),
        import('../../src/components/article/progress-bar'),
        import('../../src/components/article/dock'),
        import('../../src/components/article/breadcrumbs'),
        import('../../src/components/article/title'),
        import('../../src/components/article/end-card'),
      ]);
    // Later stories replace one file each and keep these props (AD-17 pattern).
    expect(renderToStaticMarkup(createElement(Toc, { headings: article.headings }))).toMatch(/^<nav[^>]*aria-label="In this post"/); // #48 built it, the props stayed
    expect(renderToStaticMarkup(createElement(ProgressBar, { target: '[data-article-body]' }))).toContain('data-progress-bar'); // #119 built it
    expect(renderToStaticMarkup(createElement(Dock, { headings: article.headings }))).toBe('');
    expect(renderToStaticMarkup(createElement(EndCard, { article, articles, series }))).toBe('');

    const crumbs = renderToStaticMarkup(createElement(Breadcrumbs, { series: { slug: 'pipelines', title: 'Pipelines' }, article: { slug: article.slug, title: article.title } }));
    expect(crumbs.replace(/<[^>]+>/g, '')).toBe(`Home / Pipelines / ${article.title}`);
    expect(crumbs).not.toMatch(/<a\b|<button\b/); // plain text until S16 makes them links

    const title = renderToStaticMarkup(createElement(Title, { title: article.title, summary: article.summary }));
    expect(plain(title.match(/<h1[^>]*>.*?<\/h1>/)![0])).toBe(article.title);
    expect(plain(title)).toContain(article.summary);
    expect(title).not.toMatch(/<a\b|<button\b/); // words are spans (#52), never links or controls
  });

  it('the fixture keeps sections of 3-6 paragraphs (Miller)', () => {
    const tree = createProcessor({ remarkPlugins: [remarkGfm] }).parse(fixture().body) as Root;
    const sections: number[] = [0];
    tree.children.forEach((node: RootContent) => {
      if (node.type === 'heading') sections.push(0);
      else if (node.type === 'paragraph') sections[sections.length - 1] += 1;
    });
    expect(sections.length).toBe(fixture().headings.length + 1); // the intro, then one section per h2/h3
    for (const count of sections) expect(count).toBeGreaterThanOrEqual(3);
    for (const count of sections) expect(count).toBeLessThanOrEqual(6);
    expect(fixture().headings.every((h) => h.depth === 2 || h.depth === 3)).toBe(true);
  });
});
