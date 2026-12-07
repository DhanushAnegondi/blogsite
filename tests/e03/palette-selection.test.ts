// #210 the keyboard-selected palette row is clearly marked (3:1 against the panel, both themes); #207 the plate never writes
// a 0px box for a row that is not laid out (a closed dialog), so it cannot regrow from 0 on the next open.
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { HighlightPlate, movePlate } from '../../src/components/shell/highlight-plate';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const css = read('app/globals.css');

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

describe('#210 the selected palette row', () => {
  for (const theme of ['light', 'dark'] as const) {
    it(`its outline is >= 3:1 against the panel in the ${theme} theme (WCAG 1.4.11)`, () => {
      const line = resolve(decl('--plate-selected-line'), theme);
      const panel = resolve(decl('--tile'), theme); // the palette panel is bg-tile
      expect(contrast(line, panel), `${line} on ${panel}`).toBeGreaterThanOrEqual(3);
    });
  }

  it('the palette plate is the selected variant (a fill and the strong outline); the index plate stays the hover texture', () => {
    expect(renderToStaticMarkup(createElement(HighlightPlate, { ref: null, selected: true }))).toMatch(/\bselected-plate\b/);
    expect(renderToStaticMarkup(createElement(HighlightPlate, { ref: null }))).toMatch(/\bdot-plate\b/);
    expect(read('src/components/search/results.tsx')).toMatch(/<HighlightPlate\s+ref=\{plate\}\s+selected\b/);
    expect(css).toMatch(/@utility selected-plate\s*\{[^}]*--plate-selected-fill[^}]*--plate-selected-line/s);
  });
});

describe('#207 movePlate on a row that is not laid out', () => {
  const fakePlate = (shown: boolean) => {
    const attrs = new Set(shown ? ['data-shown'] : []);
    return {
      style: { transform: 'translateY(28px)', height: '44px', transitionProperty: '' },
      offsetHeight: 44,
      hasAttribute: (n: string) => attrs.has(n),
      setAttribute: (n: string) => void attrs.add(n),
      removeAttribute: (n: string) => void attrs.delete(n),
    };
  };

  it('hides the plate and leaves its last box alone when the row has no height (dialog display:none)', () => {
    const plate = fakePlate(true);
    movePlate(plate as unknown as HTMLElement, { offsetTop: 0, offsetHeight: 0 } as HTMLElement);
    expect(plate.hasAttribute('data-shown')).toBe(false);
    expect(plate.style.transform).toBe('translateY(28px)');
    expect(plate.style.height).toBe('44px');
  });

  it('still reveals in place on a laid-out row', () => {
    const plate = fakePlate(false);
    movePlate(plate as unknown as HTMLElement, { offsetTop: 88, offsetHeight: 44 } as HTMLElement);
    expect(plate.hasAttribute('data-shown')).toBe(true);
    expect(plate.style.transform).toBe('translateY(88px)');
    expect(plate.style.height).toBe('44px');
  });
});
