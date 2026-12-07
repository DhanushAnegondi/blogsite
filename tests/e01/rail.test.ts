import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onPaletteOpen } from '../../src/lib/palette-bus';
import { activeHref, buildNavItems, MAX_NAV } from '../../src/components/shell/nav-items';
import { keyHint } from '../../src/components/shell/key-hint';

const series = (n: number) => Array.from({ length: n }, (_, i) => ({ slug: `s${i + 1}`, title: `Series ${i + 1}` }));

describe('nav items (E01-REQ-30)', () => {
  it('lists Writing first, series in metadata order, About, then Suggestions only with the flag', () => {
    const off = buildNavItems(series(4), false);
    expect(off.map((i) => i.label)).toEqual(['Writing', 'Series 1', 'Series 2', 'Series 3', 'Series 4', 'About']);
    expect(off.map((i) => i.href)).toEqual(['/', '/series/s1', '/series/s2', '/series/s3', '/series/s4', '/about']);
    const on = buildNavItems(series(4), true);
    expect(on).toHaveLength(7);
    expect(on.at(-1)).toEqual({ href: '/suggestions', label: 'Suggestions' });
  });

  it('never shows more than 7 links: many series collapse into one Series link', () => {
    for (const n of [0, 4, 5, 9]) {
      for (const flag of [false, true]) expect(buildNavItems(series(n), flag).length).toBeLessThanOrEqual(MAX_NAV);
    }
    const many = buildNavItems(series(9), true);
    expect(many.map((i) => i.label)).toEqual(['Writing', 'Series', 'About', 'Suggestions']);
    expect(many[1].href).toBe('/series');
  });
});

describe('current route (E01-REQ-31)', () => {
  const items = buildNavItems(series(2), true);
  it('marks one link: exact for Writing, prefix for the rest', () => {
    expect(activeHref('/', items)).toBe('/');
    expect(activeHref('/about', items)).toBe('/about');
    expect(activeHref('/about/', items)).toBe('/about');
    expect(activeHref('/series/s2', items)).toBe('/series/s2');
    expect(activeHref('/series/s2/extra', items)).toBe('/series/s2');
    expect(activeHref('/suggestions', items)).toBe('/suggestions');
  });
  it('marks nothing on a route the nav does not list, and never mistakes a prefix of a name', () => {
    expect(activeHref('/writing/some-post', items)).toBeNull();
    expect(activeHref('/series/s22', items)).toBeNull();
    expect(activeHref('/aboutish', items)).toBeNull();
  });
});

describe('key hint (EXPERIENCE: Paradox of the active user)', () => {
  it('is Ctrl K everywhere except Apple platforms, which show the command symbol', () => {
    expect(keyHint('Win32')).toBe('Ctrl K');
    expect(keyHint('Linux x86_64')).toBe('Ctrl K');
    expect(keyHint('')).toBe('Ctrl K');
    expect(keyHint('MacIntel')).toBe('\u2318 K');
    expect(keyHint('iPhone')).toBe('\u2318 K');
  });
});

describe('search button (E01-REQ-40, AC-6)', () => {
  afterEach(() => vi.resetModules());

  it('is icon-only (#177): the name and the key hint live in its tooltip; a click opens the palette through the bus', async () => {
    let captured: Record<string, unknown> = {};
    let tip: { label?: string; shortcut?: string } = {};
    vi.doMock('../../src/components/ui/icons', () => ({
      IconButton: (props: Record<string, unknown>) => {
        captured = props;
        return createElement('button', { 'aria-label': props.label as string }, props.children as ReactNode);
      },
    }));
    vi.doMock('../../src/components/ui/tooltip', () => ({
      useTooltip: (o: { label: string; shortcut?: string }) => {
        tip = o;
        return { 'aria-label': o.label };
      },
    }));
    const { SearchButton } = await import('../../src/components/shell/search-button');
    const html = renderToStaticMarkup(createElement(SearchButton));
    expect(html).toBe('<button aria-label="Search"></button>'); // no visible text, no kbd chip
    expect(tip).toEqual({ label: 'Search', shortcut: 'Ctrl K' });
    expect(captured.icon).toBe('search');
    expect(captured['aria-keyshortcuts']).toBe('Control+K Meta+K');
    vi.doUnmock('../../src/components/ui/tooltip');
    const opened = vi.fn();
    const off = onPaletteOpen(opened);
    (captured.onClick as () => void)();
    expect(opened).toHaveBeenCalledTimes(1);
    off();
    vi.doUnmock('../../src/components/ui/icons');
  });
});
