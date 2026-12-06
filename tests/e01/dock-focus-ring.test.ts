// #135: the focus ring on a dock control must reach 3:1 (WCAG 1.4.11 / 2.4.11) against the dock in both themes.
// The dock is dark in light and in dark theme, so the page-ground ring (--focus-ring = gray-12) cannot be the dock's ring.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const css = read('app/globals.css');
const tooltip = read('src/components/ui/tooltip/tooltip.tsx');

const decl = (name: string): string => {
  const m = css.match(new RegExp(`${name}:\s*([^;]+);`));
  if (!m) throw new Error(`${name} missing from app/globals.css`);
  return m[1].trim();
};

/** Resolve a token to a hex colour for one theme: follows var() and picks the light-dark() side. */
const resolve = (value: string, theme: 'light' | 'dark'): string => {
  const v = value.trim();
  const ref = v.match(/^var\((--[\w-]+)\)$/);
  if (ref) return resolve(decl(ref[1]), theme);
  const ld = v.match(/^light-dark\(\s*(#[0-9a-f]{6})\s*,\s*(#[0-9a-f]{6})\s*\)$/i);
  if (ld) return theme === 'light' ? ld[1] : ld[2];
  if (/^#[0-9a-f]{6}$/i.test(v)) return v;
  throw new Error(`cannot resolve ${v}`);
};

const lum = (hex: string): number => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string): number => {
  const [x, y] = [lum(a), lum(b)];
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
};

/** The ring token a TooltipButton paints: its own `focus-visible:outline-<token>` class, else the global --focus-ring. */
const dockRingToken = (): string => {
  const cls = tooltip.match(/focus-visible:outline-([a-z-]+)/);
  return cls ? `--${cls[1]}` : '--focus-ring';
};

describe('dock focus ring contrast (#135)', () => {
  it('the contrast helper matches known values (black/white 21, equal 1)', () => {
    expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 1);
    expect(contrast('#202020', '#202020')).toBeCloseTo(1, 5);
  });

  for (const theme of ['light', 'dark'] as const) {
    it(`TooltipButton ring is >= 3:1 against the dock in the ${theme} theme`, () => {
      const token = dockRingToken();
      const ring = resolve(decl(token), theme);
      const dock = resolve(decl('--dock'), theme);
      expect(contrast(ring, dock), `${token} ${ring} on dock ${dock}`).toBeGreaterThanOrEqual(3);
    });
  }

  it('keeps the page-ground ring on gray-12 (#16 AC-7)', () => {
    expect(decl('--focus-ring')).toBe('var(--g12)');
  });
});
