import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { THEME_KEY, nextTheme, readTheme } from '../../src/components/shell/theme-logic';
import { applyStoredTheme } from '../../src/components/shell/theme-script';

describe('theme control logic (E01-REQ-12, AD-14)', () => {
  it('flips light to dark and back', () => {
    expect(nextTheme('light')).toBe('dark');
    expect(nextTheme('dark')).toBe('light');
  });

  it('reads data-theme: only light and dark count, anything else is unresolved', () => {
    expect(readTheme('dark')).toBe('dark');
    expect(readTheme('light')).toBe('light');
    expect(readTheme(undefined)).toBeNull();
    expect(readTheme('')).toBeNull();
    expect(readTheme('sepia')).toBeNull();
  });

  it('writes the same storage key the layout script reads (one key, AD-14)', () => {
    const script = readFileSync(new URL('../../src/components/shell/theme-script.ts', import.meta.url), 'utf8');
    expect(THEME_KEY).toBe('theme');
    expect(script).toContain(`localStorage.getItem("${THEME_KEY}")`);
    expect(script).toContain('dataset.theme');
  });
});

// #145: Next serves the render-error shell without the root layout, so its head script never runs on a hard load.
describe('error shells keep the stored theme (#145)', () => {
  const root = (file: string) => readFileSync(new URL(`../../${file}`, import.meta.url), 'utf8');
  const html = (theme?: string) => ({ dataset: theme ? { theme } : {} as Record<string, string> });

  /** A browser stand-in: a stored value, the OS preference, and the <html> element. */
  const browser = (stored: string | null, osDark: boolean, theme?: string) => {
    const el = html(theme);
    vi.stubGlobal('document', { documentElement: el });
    vi.stubGlobal('localStorage', { getItem: (k: string) => (k === 'theme' ? stored : null) });
    vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('dark') && osDark }));
    return el;
  };
  afterEach(() => vi.unstubAllGlobals());

  it('a stored light theme wins over a dark OS when <html> has no theme', () => {
    const el = browser('light', true);
    applyStoredTheme();
    expect(el.dataset.theme).toBe('light');
  });

  it('nothing stored follows the OS', () => {
    expect(readTheme((() => { const el = browser(null, true); applyStoredTheme(); return el.dataset.theme; })())).toBe('dark');
    expect(readTheme((() => { const el = browser(null, false); applyStoredTheme(); return el.dataset.theme; })())).toBe('light');
  });

  it('a theme the layout script already set is left alone', () => {
    const el = browser('dark', false, 'light');
    applyStoredTheme();
    expect(el.dataset.theme).toBe('light');
  });

  it('both error shells call it before paint', () => {
    for (const file of ['app/error.tsx', 'app/global-error.tsx']) {
      const src = root(file);
      expect(src, file).toContain("import { applyStoredTheme } from '../src/components/shell/theme-script'");
      expect(src, file).toMatch(/useLayoutEffect\(\s*applyStoredTheme\s*,\s*\[\]\s*\)/);
    }
  });

  it('the theme script text lives in one module', () => {
    for (const file of ['app/layout.tsx', 'app/error.tsx', 'app/global-error.tsx']) expect(root(file), file).not.toMatch(/localStorage\.getItem/);
  });
});
