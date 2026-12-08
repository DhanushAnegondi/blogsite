// #230: AIMessage is the user bubble only. No model replies exist (OQ-4), so there is no `from` prop and no assistant variant.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import AIMessage from '../../src/components/vendor/smoothui/ai-message';

const html = renderToStaticMarkup(createElement(AIMessage, { at: '2026-12-07T10:00:00Z', copyText: 'hi' }, 'hi'));

describe('AIMessage (#230)', () => {
  it('renders the user bubble with no props for it: gray-3 fill, bottom-right tail, row reversed, items to the right', () => {
    for (const cls of ['bg-gray-3', 'rounded-br-md', 'flex-row-reverse', 'items-end']) expect(html, cls).toContain(cls);
  });

  it('carries no assistant classes (gray-4 fill, bottom-left tail, plain flex-row)', () => {
    for (const cls of ['bg-gray-4', 'rounded-bl-md']) expect(html, cls).not.toContain(cls);
    expect(html).not.toMatch(/\bflex-row(?!-reverse)\b/);
  });
});
