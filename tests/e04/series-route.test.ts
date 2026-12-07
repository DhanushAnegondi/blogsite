import path from 'node:path';
import type { ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { clearContentCache, getSeries } from '../../src/content/index';

// E04-REQ-01/03/04/07 and AC-1, AC-4 of #65. The page module is imported lazily so a missing file fails its own tests
// (RED) instead of the whole suite at load.
const fixtures = path.resolve(__dirname, '../fixtures/content');
const loadPage = () => import('../../app/series/[series]/page');
const params = (series: string) => ({ params: Promise.resolve({ series }) });

async function renderPage(series: string): Promise<string> {
  const { default: SeriesPage } = await loadPage();
  return renderToStaticMarkup((await SeriesPage(params(series))) as ReactElement);
}
const plain = (html: string) => html.replace(/<style[\s\S]*?<\/style>|<[^>]+>/g, '');
const count = (html: string, needle: string) => html.split(needle).length - 1;

let before: string | undefined;
beforeAll(() => {
  before = process.env.CONTENT_DIR;
  process.env.CONTENT_DIR = fixtures;
});
beforeAll(() => loadPage().catch(() => undefined), 60_000); // a missing page fails each test below, not the suite
afterAll(() => {
  if (before === undefined) delete process.env.CONTENT_DIR;
  else process.env.CONTENT_DIR = before;
});
beforeEach(() => clearContentCache());

describe('series route', () => {
  it('static params per series', async () => {
    const { generateStaticParams, dynamicParams } = await loadPage();
    const slugs = getSeries(fixtures).map((s) => s.slug);
    expect(slugs).toEqual(['papers', 'pipelines']);
    expect(await generateStaticParams()).toEqual(slugs.map((series) => ({ series })));
    expect(dynamicParams).toBe(false); // an unknown slug is a 404, never rendered on request (AD-1)
  });

  it('unknown slug calls notFound()', async () => {
    const { default: SeriesPage } = await loadPage();
    await expect(SeriesPage(params('nope'))).rejects.toMatchObject({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' });
  });

  it('members in metadata order with x of n; planned row has no link', async () => {
    const html = await renderPage('pipelines');
    const text = plain(html);
    const at = ['First post', 'Second post', 'Idempotent loads'].map((t) => text.indexOf(t));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect(at).toEqual([...at].sort((a, b) => a - b)); // metadata order
    const x = ['1 of 3', '2 of 3', '3 of 3'].map((t) => text.indexOf(t));
    expect(x.every((i) => i >= 0)).toBe(true);
    expect(x).toEqual([...x].sort((a, b) => a - b));

    const rows = [...html.matchAll(/<(a|div)\b[^>]*data-series-member[^>]*>[\s\S]*?<\/\1>/g)];
    expect(rows).toHaveLength(3);
    expect(rows.map((r) => r[1])).toEqual(['a', 'a', 'div']); // published rows link, the planned one is a div
    expect(rows[0][0]).toContain('href="/writing/first-post"');
    expect(rows[2][0]).not.toContain('href');
    expect(rows[2][0]).toContain('data-planned');
    expect(plain(rows[2][0])).toContain('planned');

    expect(text).toContain('in progress'); // Zeigarnik: one planned member marks the series unfinished
    expect(count(html, 'data-status')).toBe(1 + 1); // the header dot + the planned row's square
  });

  it('planned member leads in metadata order, not date order', async () => {
    const text = plain(await renderPage('papers'));
    const planned = text.indexOf('Attention revisited');
    expect(planned).toBeGreaterThanOrEqual(0);
    expect(planned).toBeLessThan(text.indexOf('Third post'));
    expect(text).toContain('1 of 2');
    expect(text).toContain('2 of 2');
  });
});
