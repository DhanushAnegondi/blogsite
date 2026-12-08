import path from 'node:path';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { clearContentCache } from '../../src/content/index';

// #196: the article meta line splits inside "6 min read".
const fixtures = path.resolve(__dirname, '../fixtures/content');

describe('article meta line (#196)', () => {
  let before: string | undefined;
  beforeAll(() => {
    before = process.env.CONTENT_DIR;
    process.env.CONTENT_DIR = fixtures;
  });
  afterAll(() => {
    if (before === undefined) delete process.env.CONTENT_DIR;
    else process.env.CONTENT_DIR = before;
  });
  beforeEach(() => clearContentCache());

  const nowrapTokens = async (slug: string): Promise<string[]> => {
    const { default: ArticlePage } = await import('../../app/writing/[slug]/page');
    const html = renderToStaticMarkup((await ArticlePage({ params: Promise.resolve({ slug }) })) as ReactElement);
    return [...html.matchAll(/<(\w+)[^>]*class="[^"]*\bwhitespace-nowrap\b[^"]*"[^>]*>(.*?)<\/\1>/g)].map((m) => m[2].replace(/<[^>]+>/g, ''));
  };

  it('keeps the date and "N min read" each on one line', async () => {
    const tokens = await nowrapTokens('uj1-fixture');
    expect(tokens).toContain('6 min read');
    expect(tokens).toContain('Nov 21, 2026');
  }, 60_000);

  it('keeps "x of n" on one line for a series member', async () => {
    expect(await nowrapTokens('first-post')).toContain('1 of 3');
  }, 60_000);

  // #251: the sourcetms note header is the h1 and one meta line, nothing else.
  const page = async (slug: string): Promise<string> => {
    const { default: ArticlePage } = await import('../../app/writing/[slug]/page');
    return renderToStaticMarkup((await ArticlePage({ params: Promise.resolve({ slug }) })) as ReactElement);
  };
  const strip = (html: string) => html.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, '');

  it.each(['uj1-fixture', 'first-post'])('header holds only the h1 and the meta line (#251) on %s', async (slug) => {
    const html = await page(slug);
    const header = html.match(/<article[\s\S]*?<header[^>]*>([\s\S]*?)<\/header>/)?.[1] ?? '';
    expect(header.match(/<h1[ >]/g)).toHaveLength(1);
    expect(header.match(/<p[ >]/g)).toHaveLength(1);
    expect(html).not.toContain('aria-label="Breadcrumb"');
    expect(header).not.toContain('Cover for');
    expect(strip(header.match(/<p[\s\S]*?<\/p>/)![0])).toMatch(/^[A-Z][a-z]{2} [0-9]{1,2}, [0-9]{4}.*[0-9]+ min read/);
  }, 60_000);

  // #309: the reference's meta line has gap 3.5px 8.75px (10.5px from lg) and normal digits; our --spacing is 4px, so px values.
  it.each(['uj1-fixture', 'first-post'])('the meta line gap and digits match the reference (#309) on %s', async (slug) => {
    const cls = (await page(slug)).match(/<header[\s\S]*?<p class="([^"]*)"/)![1].split(' ');
    expect(cls).toEqual(expect.arrayContaining(['gap-x-[8.75px]', 'gap-y-[3.5px]', 'lg:gap-x-[10.5px]']));
    expect(cls).not.toContain('tabular-nums');
  }, 60_000);

  it('names the series with its place for a member, the series alone for a non-member (#251)', async () => {
    const member = strip((await page('first-post')).match(/<header[\s\S]*?<\/header>/)![0]);
    expect(member).toContain('Pipelines');
    expect(member).toContain('1 of 3');
    const loner = strip((await page('uj1-fixture')).match(/<header[\s\S]*?<\/header>/)![0]);
    expect(loner).toContain('Pipelines');
    expect(loner).not.toMatch(/[0-9]+ of [0-9]+/);
  }, 60_000);
});
