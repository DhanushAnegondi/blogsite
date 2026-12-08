import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { inputAllowsTooltip } from '../../src/components/ui/tooltip/logic';

describe('search button on a phone (#150, icon-only since issue 177)', () => {
  afterEach(() => vi.resetModules());
  it('prints no key hint in the button at any width and keeps the accessible name', async () => {
    vi.doMock('../../src/components/ui/icons', () => ({
      IconButton: (props: Record<string, unknown>) =>
        createElement('button', { 'aria-label': props.label as string }, props.children as ReactNode),
    }));
    const { TooltipGroup } = await import('../../src/components/ui/tooltip');
    const { SearchButton } = await import('../../src/components/shell/search-button');
    const html = renderToStaticMarkup(createElement(TooltipGroup, null, createElement(SearchButton)));
    const button = html.match(/<button[^>]*aria-label="Search"[^>]*>(.*?)<\/button>/)!;
    expect(button[1]).toBe(''); // icon only: no visible text, no kbd chip
    expect(html).not.toMatch(/data-key-hint/);
    vi.doUnmock('../../src/components/ui/icons');
  });
  it('a touch reader never gets the tooltip that carries the hint (no keyboard on a phone)', () => {
    expect(inputAllowsTooltip({ pointerType: 'touch', hoverNone: true })).toBe(false);
    expect(inputAllowsTooltip({ pointerType: 'mouse', hoverNone: false })).toBe(true);
  });
});
