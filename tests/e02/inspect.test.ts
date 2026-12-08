import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';

// E02-REQ-09 / E02-REQ-24 (#50). The module is imported lazily so a missing file fails its own tests (RED), not the suite.
const load = () => import('../../src/components/article/inspect');

const markup = async (title = 'More', body = 'Body text.'): Promise<string> => {
  const { Inspect } = await load();
  return renderToStaticMarkup(createElement(Inspect, { title }, createElement('p', null, body)));
};

describe('Inspect server markup (JavaScript off)', () => {
  it('is a native details that starts collapsed, with the title in its summary', async () => {
    const html = await markup('What the gate checks');
    expect(html).toMatch(/^<details[^>]*><summary[^>]*>What the gate checks<\/summary>/);
    expect(html).not.toMatch(/<details[^>]*\sopen/);
  });

  it('marks itself for the client layer and carries no aria-expanded that could go stale without script', async () => {
    const html = await markup();
    expect(html).toContain('data-inspect');
    expect(html).not.toContain('aria-expanded');
  });

  it('keeps the summary a target of 48px, DESIGN.md inspect-block (INV-6 asks 44) and its body inside the details', async () => {
    const html = await markup('T', 'Inner body.');
    expect(html).toMatch(/<summary[^>]*class="[^"]*min-h-12/);
    expect(html.indexOf('Inner body.')).toBeGreaterThan(html.indexOf('</summary>'));
  });

  it('is the component the MDX map renders', async () => {
    const { Inspect } = await load();
    const { mdxComponents } = await import('../../src/components/mdx/map');
    expect(mdxComponents.Inspect).toBe(Inspect);
  });
});

describe('open blocks kept in the history entry (E02-REQ-24)', () => {
  it('reads the open indexes back and ignores anything that is not a list of whole numbers', async () => {
    const { readOpen, writeOpen } = await load();
    expect(readOpen(writeOpen({}, [0, 2]))).toEqual([0, 2]);
    expect(readOpen(null)).toEqual([]);
    expect(readOpen({})).toEqual([]);
    expect(readOpen({ inspectOpen: 'x' })).toEqual([]);
    expect(readOpen({ inspectOpen: [1, -1, 1.5, 'a', null, 3] })).toEqual([1, 3]);
  });

  it("keeps Next's own history keys, and drops its own key when nothing is open", async () => {
    const { readOpen, writeOpen } = await load();
    const next = { __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: ['', {}] };
    const withOpen = writeOpen(next, [1]);
    expect(withOpen).toMatchObject(next);
    expect(readOpen(withOpen)).toEqual([1]);
    const cleared = writeOpen(withOpen, []);
    expect(cleared).toEqual(next);
    expect('inspectOpen' in cleared).toBe(false);
    expect(next).toEqual({ __NA: true, __PRIVATE_NEXTJS_INTERNALS_TREE: ['', {}] }); // the input is not mutated
  });
});
