import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { THEME_KEY, nextTheme, readTheme } from '../../src/components/shell/theme-logic';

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
    const layout = readFileSync(new URL('../../app/layout.tsx', import.meta.url), 'utf8');
    expect(THEME_KEY).toBe('theme');
    expect(layout).toContain(`localStorage.getItem("${THEME_KEY}")`);
    expect(layout).toContain('dataset.theme');
  });
});
