// Pure theme rules. The layout script (AD-14) is the only reader of storage and sets data-theme before first paint;
// the control reads data-theme, flips it, and writes the same key.
export type Theme = 'light' | 'dark';

export const THEME_KEY = 'theme';

export function nextTheme(current: Theme): Theme {
  return current === 'dark' ? 'light' : 'dark';
}

/** data-theme as the layout script leaves it: light or dark, else unresolved (null). */
export function readTheme(attr: string | undefined): Theme | null {
  return attr === 'light' || attr === 'dark' ? attr : null;
}
