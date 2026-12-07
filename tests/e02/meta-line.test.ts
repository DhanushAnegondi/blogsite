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
});
