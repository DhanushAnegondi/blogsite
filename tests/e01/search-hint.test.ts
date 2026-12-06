import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

describe('search button on a phone (#150)', () => {
  afterEach(() => vi.resetModules());
  it('hides the key hint under 1024px and keeps the visible name', async () => {
    vi.doMock('../../src/components/ui/icons', () => ({
      IconButton: (props: Record<string, unknown>) =>
        createElement('button', { 'aria-label': props.label as string }, props.children as ReactNode),
    }));
    const { SearchButton } = await import('../../src/components/shell/search-button');
    const html = renderToStaticMarkup(createElement(SearchButton));
    expect(html).toMatch(/<kbd[^>]*data-key-hint[^>]*class="[^"]*max-lg:hidden|<kbd[^>]*class="[^"]*max-lg:hidden[^"]*"[^>]*data-key-hint/);
    expect(html).toContain('aria-label="Search"');
    expect(html).toContain('Search');
    vi.doUnmock('../../src/components/ui/icons');
  });
});
