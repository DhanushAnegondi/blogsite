import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { cn } from '../../src/lib/cn';
import { prefersReducedMotion, REDUCED_MOTION_QUERY } from '../../src/motion/reduced';
import { DUR, EASE, EASE_CSS } from '../../src/motion/tokens';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const css = read('app/globals.css');

/** Value of the first `--name: value;` declaration in the stylesheet. */
const cssVar = (name: string): string => {
  const m = css.match(new RegExp(`${name}:\\s*([^;]+);`));
  if (!m) throw new Error(`--${name.replace(/^--/, '')} missing from app/globals.css`);
  return m[1].trim().replace(/\s+/g, ' ');
};

// DESIGN.md#colors, copied here because CI cannot read _bmad-output. Radix gray 1..12, light then dark.
const GRAY_LIGHT = ['#fcfcfc', '#f9f9f9', '#f0f0f0', '#e8e8e8', '#e0e0e0', '#d9d9d9', '#cecece', '#bbbbbb', '#8d8d8d', '#838383', '#646464', '#202020'];
const GRAY_DARK = ['#111111', '#191919', '#222222', '#2a2a2a', '#313131', '#3a3a3a', '#484848', '#606060', '#6e6e6e', '#7b7b7b', '#b4b4b4', '#eeeeee'];

describe('tokens', () => {
  it('css and ts tokens agree', () => {
    const nums = cssVar('--ease').match(/cubic-bezier\(([^)]+)\)/)![1].split(',').map(Number);
    expect(nums).toEqual([0.23, 1, 0.32, 1]);
    expect(EASE).toEqual(nums);
    expect(EASE_CSS).toBe('cubic-bezier(0.23, 1, 0.32, 1)');
    expect(DUR).toEqual({ colour: 150, plate: 180, reflow: 400 });
    expect(cssVar('--dur-colour')).toBe(`${DUR.colour}ms`);
    expect(cssVar('--dur-plate')).toBe(`${DUR.plate}ms`);
    expect(cssVar('--dur-reflow')).toBe(`${DUR.reflow}ms`);
  });

  it('holds every Radix gray step for both themes as a light-dark pair', () => {
    GRAY_LIGHT.forEach((light, i) => {
      expect(cssVar(`--g${i + 1}`)).toBe(`light-dark(${light}, ${GRAY_DARK[i]})`);
    });
  });

  it('maps the semantic grounds to the gray steps and keeps marker and status fixed', () => {
    expect(cssVar('--background')).toBe('var(--g1)');
    expect(cssVar('--text')).toBe('var(--g12)');
    expect(cssVar('--focus-ring')).toBe('var(--g12)');
    expect(cssVar('--selection')).toBe('#ffe52f');
    expect(cssVar('--in-progress')).toBe('#e07a12');
    expect(cssVar('--dock')).toBe('light-dark(#191919, #222222)');
    expect(cssVar('--dock-line')).toBe('light-dark(#2a2a2a, #3a3a3a)');
  });

  it('paints selection with the marker, focus with a 2px gray-12 ring, and zeroes durations for reduced motion', () => {
    expect(css).toMatch(/::selection\s*\{[^}]*background(-color)?:\s*var\(--selection\)/);
    expect(css).toMatch(/:focus-visible\s*\{[^}]*outline:\s*2px solid var\(--focus-ring\)[^}]*outline-offset:\s*2px/);
    const reduced = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?\})\s*\}/);
    expect(reduced, 'reduced-motion block').not.toBeNull();
    for (const n of ['colour', 'plate', 'reflow']) expect(reduced![1]).toMatch(new RegExp(`--dur-${n}:\\s*0ms`));
  });

  it('sets the type roles from sourcetms.md (#177): Inter only, 14px root, 14/21 UI, 13 meta, 17/28.05 body', () => {
    expect(css).toMatch(/html\s*\{[^}]*font-size:\s*14px/);
    expect(cssVar('--spacing')).toBe('4px'); // the 14px root must not shrink the 44px targets (h-11, size-11)
    expect(cssVar('--text-ui')).toBe('14px');
    expect(cssVar('--text-ui--line-height')).toBe('21px');
    expect(cssVar('--text-ui--letter-spacing')).toBe('-0.006em');
    expect(cssVar('--text-label--line-height')).toBe('22.4px');
    expect(cssVar('--text-meta')).toBe('13px');
    expect(cssVar('--text-body')).toBe('17px');
    expect(cssVar('--text-body--line-height')).toBe('28.05px');
    expect(cssVar('--text-body--letter-spacing')).toBe('-0.011em');
    expect(cssVar('--font-mono')).toContain('var(--font-jetbrains-mono)');
    expect(css).not.toMatch(/--font-display|pirata/i);
    expect(css).toMatch(/body\s*\{[^}]*@apply font-sans text-ui/);
    expect(css).toMatch(/body\s*\{[^}]*-webkit-font-smoothing:\s*antialiased/);
  });

  it('splits the old 22px title into the article heading scale, desktop and phone (#177)', () => {
    expect([cssVar('--text-lead'), cssVar('--text-lead--line-height')]).toEqual(['18px', '28.8px']);
    expect([cssVar('--text-h1'), cssVar('--text-h1--line-height'), cssVar('--text-h1--letter-spacing'), cssVar('--text-h1--font-weight')]).toEqual(['18px', '24.3px', '-0.012em', '500']);
    expect([cssVar('--text-h1-phone'), cssVar('--text-h1-phone--letter-spacing'), cssVar('--text-h1-phone--font-weight')]).toEqual(['27px', '-0.024em', '600']);
    expect([cssVar('--text-h2'), cssVar('--text-h2--line-height'), cssVar('--text-h2--letter-spacing'), cssVar('--text-h2--font-weight')]).toEqual(['16px', '20.8px', '-0.02em', '600']);
    expect([cssVar('--text-h2-phone'), cssVar('--text-h2-phone--line-height')]).toEqual(['20px', '26px']);
    expect([cssVar('--text-h3'), cssVar('--text-h3--font-weight'), cssVar('--text-h3-phone')]).toEqual(['15px', '600', '18px']);
    expect([cssVar('--text-row-phone'), cssVar('--text-row-phone--line-height')]).toEqual(['16px', '24px']);
  });

  it('maps every utility gray step to its token, so bg-gray-5 (cover stub) resolves', () => {
    for (let n = 1; n <= 12; n++) expect(cssVar(`--color-gray-${n}`)).toBe(`var(--g${n})`);
  });

  it('keeps the remaining semantic tokens, the marker out of utilities and the default ease out', () => {
    expect(cssVar('--text-secondary')).toBe('var(--g11)');
    expect(cssVar('--hairline')).toBe('var(--g4)');
    expect(cssVar('--tile')).toBe('light-dark(#ffffff, #222222)');
    expect(cssVar('--on-selection')).toBe('#202020');
    expect(cssVar('--dock-ink')).toBe('#b4b4b4');
    expect(cssVar('--dock-ink-hover')).toBe('#eeeeee');
    expect(css).not.toMatch(/--color-(on-)?selection:/);
    expect(css).toMatch(/--ease-\*:\s*initial/);
    expect(cssVar('--text-meta--line-height')).toBe('19.5px');
    expect(cssVar('--text-small')).toBe('12px');
    expect(cssVar('--text-small--line-height')).toBe('18px');
    expect(cssVar('--text-code')).toBe('0.875em');
    expect(cssVar('--radius-row')).toBe('6px');
    for (const gone of ['--text-title', '--text-wordmark', '--text-wordmark-compact', '--text-row-initial', '--text-count-row', '--text-count-large', '--text-drop-cap']) {
      expect(css, gone).not.toMatch(new RegExp(`${gone}:`));
    }
  });
});

describe('theme script (AD-14)', () => {
  const layout = read('app/layout.tsx');
  const source = read('src/components/shell/theme-script.ts').match(/export const THEME_SCRIPT =\s*\n?\s*'([^']+)'/)?.[1];

  const run = (stored: string | null | 'throws', osDark: boolean) => {
    const el: { dataset: Record<string, string> } = { dataset: {} };
    const localStorage = {
      getItem: (k: string) => {
        if (stored === 'throws') throw new Error('blocked');
        return k === 'theme' ? stored : null;
      },
    };
    const matchMedia = (q: string) => ({ matches: q.includes('dark') && osDark });
    new Function('document', 'localStorage', 'matchMedia', source!)({ documentElement: el }, localStorage, matchMedia);
    return el.dataset.theme;
  };

  it('is inlined in the layout and html suppresses the hydration warning', () => {
    expect(source, 'THEME_SCRIPT const').toBeDefined();
    expect(layout).toContain("import { THEME_SCRIPT } from '../src/components/shell/theme-script'");
    expect(layout, 'one copy of the script, in theme-script.ts').not.toMatch(/localStorage\.getItem/);
    expect(layout).toContain('suppressHydrationWarning');
    expect(layout).toContain('dangerouslySetInnerHTML');
  });

  it.each([
    ['light', true, 'light'],
    ['dark', false, 'dark'],
    [null, true, 'dark'],
    [null, false, 'light'],
    ['sepia', true, 'dark'],
    ['throws', true, 'dark'],
  ] as const)('stored %s, os dark %s -> %s', (stored, osDark, expected) => {
    expect(run(stored, osDark)).toBe(expected);
  });
});

describe('reduced motion helper', () => {
  it('reads the media query and is false without a window', () => {
    expect(REDUCED_MOTION_QUERY).toBe('(prefers-reduced-motion: reduce)');
    expect(prefersReducedMotion()).toBe(false);
    const g = globalThis as Record<string, unknown>;
    g.window = { matchMedia: (q: string) => ({ matches: q === REDUCED_MOTION_QUERY }) };
    try {
      expect(prefersReducedMotion()).toBe(true);
    } finally {
      delete g.window;
    }
  });
});

describe('cn', () => {
  it('merges classes and keeps both a type-role size and a colour', () => {
    expect(cn('px-2', false, 'px-4')).toBe('px-4');
    expect(cn('text-ui', 'text-text-secondary')).toBe('text-ui text-text-secondary');
    expect(cn('text-ui', 'text-meta')).toBe('text-meta');
    expect(cn('rounded-tile', 'rounded-row')).toBe('rounded-row');
  });
});

describe('no raw colour in components (INV-1)', () => {
  const walk = (dir: string): string[] =>
    readdirSync(path.join(root, dir)).flatMap((n) => {
      const rel = `${dir}/${n}`;
      if (rel === 'src/components/art') return []; // object tier (INV-2) lives here
      return statSync(path.join(root, rel)).isDirectory() ? walk(rel) : /\.tsx?$/.test(n) ? [rel] : [];
    });
  it('app/ and src/components/ hold no hex or rgb literal outside art', () => {
    // #46 vendor file installed verbatim; its restyle story maps the colours to tokens and removes this entry.
    const unrestyledVendor = ['src/components/vendor/smoothui/folder-reveal.tsx'];
    const offenders = [...walk('app'), ...walk('src/components')]
      .filter((f) => !unrestyledVendor.includes(f))
      .filter((f) => /#[0-9a-fA-F]{3,8}\b|rgba?\(/.test(read(f)));
    expect(offenders).toEqual([]);
  });
});
