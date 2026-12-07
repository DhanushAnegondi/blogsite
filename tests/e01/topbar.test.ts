import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { sheetOn, wrapTab } from '../../src/components/shell/menu-sheet-logic';
import { buildNavItems } from '../../src/components/shell/nav-items';

// A button stand-in for IconButton that keeps what the top bar passes it.
const mockIcons = (seen: Array<Record<string, unknown>>) => ({
  IconButton: (props: Record<string, unknown>) => {
    seen.push(props);
    return createElement(
      'button',
      { 'aria-label': props.label as string, 'aria-expanded': props['aria-expanded'] as boolean | undefined, 'data-search': props['data-search'] as boolean | undefined },
      props.children as ReactNode,
    );
  },
});

describe('focus trap (menu sheet, INV-5)', () => {
  it('wraps Tab from the last control to the first and Shift+Tab from the first to the last', () => {
    expect(wrapTab(4, 5, false)).toBe(0);
    expect(wrapTab(0, 5, true)).toBe(4);
  });
  it('lets the browser move focus inside the loop', () => {
    expect(wrapTab(2, 5, false)).toBeNull();
    expect(wrapTab(2, 5, true)).toBeNull();
    expect(wrapTab(0, 5, false)).toBeNull();
    expect(wrapTab(4, 5, true)).toBeNull();
  });
  it('pulls focus in from outside the loop and does nothing without controls', () => {
    expect(wrapTab(-1, 5, false)).toBe(0);
    expect(wrapTab(-1, 5, true)).toBe(4);
    expect(wrapTab(-1, 0, false)).toBeNull();
  });
});

describe('the sheet belongs to the route it was opened on (#155)', () => {
  it('keeps its state while the route stays the same', () => {
    const open = { path: '/about', open: true };
    expect(sheetOn(open, '/about')).toBe(open);
  });
  it('a route change closes it and clears the route it was opened on', () => {
    expect(sheetOn({ path: '/about', open: true }, '/')).toEqual({ path: '/', open: false });
  });
  it('Back then Forward to the route it was opened on does not reopen it', () => {
    const away = sheetOn({ path: '/about', open: true }, '/'); // Back
    expect(sheetOn(away, '/about').open).toBe(false); // Forward
  });
});

describe('top bar (E01-REQ-07, E01-REQ-29)', () => {
  afterEach(() => vi.resetModules());
  const items = buildNavItems([{ slug: 'atlas', title: 'Atlas' }], false);

  async function render() {
    const seen: Array<Record<string, unknown>> = [];
    vi.doMock('../../src/components/ui/icons', () => mockIcons(seen));
    vi.doMock('next/navigation', () => ({ usePathname: () => '/' }));
    const { default: TopBar } = await import('../../src/components/shell/top-bar');
    const { TooltipGroup } = await import('../../src/components/ui/tooltip');
    // The shell mounts the TooltipGroup; Search reads it for its label and shortcut (icon-only since issue 177).
    return { html: renderToStaticMarkup(createElement(TooltipGroup, null, createElement(TopBar, { items }))), seen };
  }

  it('lists wordmark, Menu, then Search in the bar, with Menu collapsed', async () => {
    const { html, seen } = await render();
    const bar = html.slice(html.indexOf('data-top-bar'));
    const at = (s: string) => bar.indexOf(s);
    expect(at('data-wordmark')).toBeGreaterThan(-1);
    expect(at('aria-label="Menu"')).toBeGreaterThan(at('data-wordmark'));
    expect(at('data-search')).toBeGreaterThan(at('aria-label="Menu"'));
    const menu = seen.find((p) => p.label === 'Menu');
    expect(menu?.['aria-expanded']).toBe(false);
    expect(menu?.['aria-controls']).toBe('menu-sheet');
    expect(menu?.state).toBe('closed');
  }, 30_000); // the first import of next/link is slow on a cold run

  it('holds the description, the nav and the theme slot in a closed, inert sheet', async () => {
    const { html } = await render();
    const sheet = html.slice(html.indexOf('id="menu-sheet"'));
    expect(sheet).toContain('data-menu-sheet');
    expect(sheet).toMatch(/inert/);
    expect(sheet).toContain('data-lenis-prevent');
    expect(sheet.indexOf('data-menu-description')).toBeLessThan(sheet.indexOf('<nav'));
    expect(sheet).toContain('Atlas');
    expect(sheet).toContain('About');
  });

  it('ends the sheet with Search, after the nav and the theme slot, and nothing focusable after it (#156)', async () => {
    const { html } = await render();
    const sheet = html.slice(html.indexOf('id="menu-sheet"'));
    const search = sheet.indexOf('data-search');
    expect(search).toBeGreaterThan(sheet.lastIndexOf('About'));
    expect(sheet.slice(sheet.lastIndexOf('<button', search), search)).toContain('aria-label="Search"'); // icon-only: the name is the label
    const after = sheet.slice(sheet.indexOf('</button>', search));
    expect(after).not.toMatch(/<button|<a /);
  }, 30_000);
});
