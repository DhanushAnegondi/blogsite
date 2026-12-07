import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { deriveFromBody } from '../../src/content/headings';
import { getArticles } from '../../src/content/index';
import { compileMdx } from '../../src/content/mdx/compile';
import { mdxComponents } from '../../src/components/mdx/map';

const root = path.resolve(__dirname, '../..');
const fixtures = path.resolve(__dirname, '../fixtures');

async function html(body: string, headings = deriveFromBody(body).headings): Promise<string> {
  const Content = await compileMdx(body, headings);
  return renderToStaticMarkup(createElement(Content));
}

/** The ids of the h2/h3 elements that carry one, in document order. */
const htmlIds = (markup: string): string[] => [...markup.matchAll(/<h[23] id="([^"]*)"/g)].map((m) => m[1]);

const mdxFixtures = readdirSync(path.join(fixtures, 'mdx')).map((name) => ({ name, body: readFileSync(path.join(fixtures, 'mdx', name), 'utf8') }));
const articleFixtures = getArticles(path.join(fixtures, 'content')).map((a) => ({ name: `article ${a.slug}`, body: a.body, headings: a.headings }));

describe('compile', () => {
  // The uj1 fixture wraps concept terms (#57); the concept check reads CONTENT_DIR, so point it at the fixtures.
  beforeAll(() => {
    vi.stubEnv('CONTENT_DIR', path.join(fixtures, 'content'));
  });
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it.each([...mdxFixtures.map((f) => ({ ...f, headings: deriveFromBody(f.body).headings })), ...articleFixtures])(
    'heading ids match loader: $name',
    async ({ body, headings }) => {
      const markup = await html(body, headings);
      expect(htmlIds(markup)).toEqual(headings.map((h) => h.id));
    },
  );

  it('heading ids match loader on the tricky fixture, with the expected ids', async () => {
    const body = readFileSync(path.join(fixtures, 'mdx/tricky-headings.mdx'), 'utf8');
    const loaderIds = deriveFromBody(body).headings.map((h) => h.id);
    expect(htmlIds(await html(body))).toEqual(loaderIds);
    // Hand-derived, in document order (raw <h2> JSX, the h1 and the h4 are not listed).
    expect(loaderIds).toEqual([
      'setup',
      'setup-1',
      'setup-2',
      'whats-new-v20',
      'the-getarticles-call',
      'café--crème',
      '日本語-の-見出し',
      '1-numbers-first',
      'section',
      'section-1',
      'bold-and-emphasis-with-a-link',
      'setext-heading',
      'heading-inside-a-quote',
      'heading-inside-inspect',
      'setup-3',
    ]);
  });

  it('ids come from the loader headings, not from the heading text', async () => {
    const markup = await html('## Real text\n\n### Other', [
      { depth: 2, id: 'given-a', text: 'Real text' },
      { depth: 3, id: 'given-b', text: 'Other' },
    ]);
    expect(htmlIds(markup)).toEqual(['given-a', 'given-b']);
  });

  it('a headings list that does not fit the body fails the build', async () => {
    await expect(compileMdx('## One\n\n## Two', [{ depth: 2, id: 'one', text: 'One' }])).rejects.toThrow(/heading/i);
    await expect(compileMdx('## One', [{ depth: 3, id: 'one', text: 'One' }])).rejects.toThrow(/heading/i);
  });

  it('a GFM footnote compiles: its hidden h2 keeps its own id and is not a loader heading', async () => {
    const body = 'Text[^1]\n\n## A\n\n[^1]: note';
    const loaderIds = deriveFromBody(body).headings.map((h) => h.id);
    expect(loaderIds).toEqual(['a']);
    const markup = await html(body);
    expect(htmlIds(markup).filter((id) => id !== 'footnote-label')).toEqual(loaderIds);
    expect(markup).toMatch(/<h2[^>]*id="footnote-label"/);
    expect(markup).toContain('aria-describedby="footnote-label"'); // the footnote links still point at the label
  });

  it('a footnote does not hide a missing real heading', async () => {
    await expect(compileMdx('Text[^1]\n\n## A\n\n[^1]: note', [])).rejects.toThrow(/heading/i);
  });

  it('component map is the single map', async () => {
    expect(Object.keys(mdxComponents).sort()).toEqual(['CodeMorph', 'Concept', 'Diagram', 'Figure', 'Inspect', 'a', 'img']);
    expect(['mdx-components.tsx', 'src/mdx-components.tsx', 'app/mdx-components.tsx'].some((f) => existsSync(path.join(root, f)))).toBe(false);
    // The map is what the compiled MDX uses: Inspect becomes a native details/summary (EXPERIENCE a11y rules).
    const markup = await html('<Inspect title="More">\n\nBody.\n\n</Inspect>');
    expect(markup).toMatch(/<details[^>]*><summary[^>]*>More<\/summary>/);
    // External links open safely; site paths render as links; images are lazy with alt text.
    const links = await html('[a](https://example.com) [b](/about) ![pic](/x.png)');
    expect(links).toMatch(/<a href="https:\/\/example.com"[^>]*rel="noopener noreferrer"/);
    expect(links).toMatch(/<a href="\/about"/);
    expect(links).toMatch(/<img[^>]*alt="pic"[^>]*loading="lazy"|<img[^>]*loading="lazy"[^>]*alt="pic"/);
  });
});
