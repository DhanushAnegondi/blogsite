// polish5 #342 #341: the shared mark takes no props (the offsets live on the rail and top-bar links), and the mobile "In this post"
// details hides from 768, where the reference renders none. Browser positions are in tests/e2e/e02-article.sh.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import TocDetails from '../../src/components/article/toc-details';
import { Mark } from '../../src/components/shell/identity';

describe('shared mark and mobile details', () => {
  it('Mark renders the same markup whatever className a caller passes (#342)', () => {
    const withClass = createElement(Mark as unknown as (p: { className: string }) => ReturnType<typeof Mark>, { className: 'translate-y-9' });
    expect(renderToStaticMarkup(withClass)).toBe(renderToStaticMarkup(createElement(Mark)));
  });

  it('the In this post details is hidden from 768 and not only from 1280 (#341)', () => {
    const m = renderToStaticMarkup(createElement(TocDetails, { headings: [{ id: 'a', text: 'A', depth: 2 }] }));
    expect(m).toMatch(/\bmd:hidden\b/);
    expect(m).not.toMatch(/min-\[1280px\]:hidden/);
  });
});
