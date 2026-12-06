import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SkipLink } from '../../src/components/shell/skip-link';

// #124: the skip link is a real link to #main, hidden until it takes focus, then a 44px chip. The site focus ring
// comes from globals.css (:focus-visible) and is measured in tests/e2e/e01-shell.sh.
describe('skip link (E01-REQ-32, #124)', () => {
  const html = renderToStaticMarkup(createElement(SkipLink));
  const classes = (html.match(/class="([^"]*)"/)?.[1] ?? '').split(' ');

  it('is an anchor to #main that reads "Skip to content"', () => {
    expect(html).toMatch(/^<a href="#main"/);
    expect(html).toContain('>Skip to content</a>');
  });

  it('is visually hidden at rest and only appears on focus', () => {
    expect(classes).toContain('sr-only');
    expect(classes).toContain('focus:not-sr-only');
  });

  it('is a 44px target when shown, and does not override the site focus ring', () => {
    expect(classes).toContain('focus:h-11');
    expect(classes.some((c) => c.includes('outline'))).toBe(false);
  });
});
