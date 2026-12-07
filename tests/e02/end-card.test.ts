import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import type { Article, Series } from '../../src/content/index';
import { deriveFromBody } from '../../src/content/headings';
import { readMinutes } from '../../src/content/readtime';
import { STOCKS } from '../../src/components/art/qsl/stock';

// E02-REQ-20/23 (#55). Both modules are imported lazily so a missing file fails its own test (RED), not the suite.
const loadCard = async () => (await import('../../src/components/article/end-card')).default;
const loadRule = () => import('../../src/components/article/next-read');

const words = (n: number, w = 'word') => Array.from({ length: n }, () => w).join(' ');

function article(slug: string, over: Partial<Article> & { body?: string } = {}): Article {
  const body = over.body ?? `${words(50)}\n`;
  const derived = deriveFromBody(body);
  return {
    title: `Title of ${slug}`,
    date: '2026-11-21',
    summary: `Summary of ${slug}.`,
    series: 'pipelines',
    status: 'published',
    humanized: '2026-11-22',
    sticker: 'hello',
    cover: 'sticker',
    sources: [],
    facts: [],
    slug,
    file: `content/writing/${slug}.mdx`,
    ...over,
    body,
    ...derived,
    readMinutes: readMinutes(derived.wordCount),
  } as Article;
}

const series = (slug: string, call_letters: string, stock: Series['stock'], members: Series['members']): Series => ({
  slug,
  file: `content/series/${slug}.md`,
  title: slug === 'pipelines' ? 'Pipelines' : 'Papers',
  description: `About ${slug}.`,
  call_letters,
  stock,
  members,
});

const render = async (a: Article, articles: Article[], all: Series[]) =>
  renderToStaticMarkup(createElement(await loadCard(), { article: a, articles, series: all }));

describe('end card', () => {
  it('read time from word count', async () => {
    // 1,100 prose words in 11 paragraphs plus a 150-word code fence: the loader counts prose only (AD-5), so 6 minutes;
    // counting the code too would give ceil(1250 / 200) = 7.
    const body = `${Array.from({ length: 11 }, () => words(100)).join('\n\n')}\n\n\`\`\`py\n${words(150, 'x')}\n\`\`\`\n`;
    const a = article('long', { body });
    expect(a.wordCount).toBe(1100);
    const html = await render(a, [a], [series('pipelines', 'PIP', 'orange', [{ slug: 'long' }])]);
    expect(html).toContain('Ur Sig 6 MIN');
    expect(html).not.toContain('Ur Sig 7 MIN');
  });

  describe('next read rule', () => {
    const a = article('a', { date: '2026-11-01' });
    const b = article('b', { date: '2026-11-10' });
    const c = article('c', { date: '2026-11-15' });
    const paper = article('p', { date: '2026-11-20', series: 'papers', sticker: 'zoom' });
    const newest = [paper, c, b, a]; // getArticles order: newest first

    it('middle member: the next member, its title in the remarks', async () => {
      const all = [series('pipelines', 'PIP', 'orange', [{ slug: 'a' }, { slug: 'b' }, { slug: 'c' }]), series('papers', 'PPR', 'cyan', [{ slug: 'p' }])];
      const { nextRead } = await loadRule();
      expect(nextRead(a, newest, all)).toMatchObject({ next: { slug: 'b' }, endOfSeries: false, member: 1, of: 3 });
      const html = await render(a, newest, all);
      expect(html).toContain('Remarks TITLE OF B');
      expect(html).toContain('href="/writing/b"');
      expect(html).toContain('Next read');
      expect(html).toContain('href="/series/pipelines"');
    });

    it('last published member: END OF SERIES and the newest article of another series; planned and draft members are skipped', async () => {
      const all = [
        series('pipelines', 'PIP', 'orange', [{ slug: 'a' }, { slug: 'b' }, { planned: 'Idempotent loads' }, { slug: 'draft' }]),
        series('papers', 'PPR', 'cyan', [{ slug: 'p' }]),
      ];
      const { nextRead } = await loadRule();
      expect(nextRead(b, newest, all)).toMatchObject({ next: { slug: 'p' }, endOfSeries: true, member: 2, of: 4 });
      const html = await render(b, newest, all);
      expect(html).toContain('Remarks END OF SERIES');
      expect(html).toContain('href="/writing/p"');
    });

    it('only series on the site: END OF SERIES, no Next read, Back to series stays', async () => {
      const all = [series('pipelines', 'PIP', 'orange', [{ slug: 'a' }, { slug: 'b' }])];
      const { nextRead } = await loadRule();
      expect(nextRead(b, [b, a], all)).toMatchObject({ next: null, endOfSeries: true });
      const html = await render(b, [b, a], all);
      expect(html).toContain('Remarks END OF SERIES');
      expect(html).not.toContain('Next read');
      expect(html).toContain('href="/series/pipelines"');
    });

    it('article not listed in its series: member 4 of 4, END OF SERIES, renders without throwing', async () => {
      const all = [series('pipelines', 'PIP', 'orange', [{ slug: 'a' }, { slug: 'b' }, { slug: 'c' }]), series('papers', 'PPR', 'cyan', [{ slug: 'p' }])];
      const unlisted = article('u', { date: '2026-11-21' });
      const { nextRead } = await loadRule();
      expect(nextRead(unlisted, [unlisted, ...newest], all)).toMatchObject({ endOfSeries: true, member: 4, of: 4 });
      const html = await render(unlisted, [unlisted, ...newest], all);
      expect(html).toContain('Ch 4 OF 4');
      expect(html).toContain('PIP-4');
    });
  });

  it('stock: a papers article prints the cyan card', async () => {
    const p = article('p', { series: 'papers', sticker: 'zoom' });
    const html = await render(p, [p], [series('papers', 'PPR', 'cyan', [{ slug: 'p' }])]);
    expect(html).toContain(STOCKS.cyan.fill);
    expect(html).not.toContain(STOCKS.orange.fill);
    expect(html).toContain('/stickers/zoom-280@2x.webp');
  });
});
