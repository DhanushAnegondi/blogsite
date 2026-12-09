// #160: the shell is on every page, so whatever it imports statically is first-load JS. Motion's `animate` (AD-7) loads
// by import() through src/motion/load-animate.ts (AD-11); tailwind-merge is gone from the source (clsx only).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';

const root = path.resolve(__dirname, '../..');
const sourceFiles = (dir: string): string[] =>
  readdirSync(path.join(root, dir)).flatMap((name) => {
    const rel = path.join(dir, name);
    if (statSync(path.join(root, rel)).isDirectory()) return sourceFiles(rel);
    return /\.(ts|tsx)$/.test(name) ? [rel.split(path.sep).join('/')] : [];
  });
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
// #46 vendor files that still import `motion/react` statically; their restyle story must switch them to the lazy loader and drop the entry.
const unrestyledVendor = [
  'src/components/vendor/motion-primitives/toolbar-dynamic.tsx',
  'src/components/vendor/smoothui/ai-conversation.tsx', // double-quoted import, newly seen by the quote-agnostic check; motion loading unchanged
  'src/components/vendor/smoothui/folder-reveal.tsx', // LazyMotion + m (AD-7) on /series/[series]; motion loading unchanged
  'src/components/vendor/vengenceui/cursor-card.tsx', // double-quoted import, newly seen by the quote-agnostic check; motion loading unchanged
];
const files = [...sourceFiles('src'), ...sourceFiles('app')];

describe('first-load JS (#160)', () => {
  it('no source file imports `motion` or `motion/react` statically (type imports and motion/mini are fine)', () => {
    const offenders = files.filter((f) => !unrestyledVendor.includes(f)).filter((f) => /^import\s+(?!type\b)[^;]*from\s+['"]motion(\/react)?['"];?/m.test(read(f)));
    expect(offenders).toEqual([]);
  });

  it('no source file imports tailwind-merge', () => {
    expect(files.filter((f) => /from\s+['"]tailwind-merge['"]/.test(read(f)))).toEqual([]);
  });

  it('the tooltip and the press lens take animate from the lazy loader', () => {
    for (const f of ['src/components/ui/tooltip/tooltip.tsx', 'src/components/ui/press-lens.tsx']) {
      expect(read(f), f).toMatch(/from '[./]+motion\/load-animate'/);
    }
  });
});

describe('lazy animate loader (#160)', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.resetModules();
  });

  it('is empty until loaded, loads once, then hands out animate synchronously', async () => {
    const loader = await import('../../src/motion/load-animate');
    expect(loader.loadedAnimate()).toBeNull();
    const first = loader.loadMotion();
    expect(loader.loadMotion()).toBe(first);
    const animate = await first;
    expect(typeof animate).toBe('function');
    expect(loader.loadedAnimate()).toBe(animate);
  });

  it('preload starts the load on the first pointer or focus event and removes its listeners', async () => {
    const listeners = new Map<string, EventListener>();
    vi.stubGlobal('window', { requestIdleCallback: () => 1, cancelIdleCallback: () => {} });
    vi.stubGlobal('document', {
      addEventListener: (type: string, fn: EventListener) => listeners.set(type, fn),
      removeEventListener: (type: string) => listeners.delete(type),
    });
    const loader = await import('../../src/motion/load-animate');
    loader.preloadMotion();
    expect([...listeners.keys()].sort()).toEqual(['focusin', 'pointerdown', 'pointerover']);
    listeners.get('pointerover')!(new Event('pointerover'));
    expect(listeners.size).toBe(0);
    expect(typeof (await loader.loadMotion())).toBe('function');
  });

  it('preload also starts the load when the browser is idle', async () => {
    let idle: (() => void) | undefined;
    vi.stubGlobal('window', { requestIdleCallback: (fn: () => void) => ((idle = fn), 1), cancelIdleCallback: () => {} });
    vi.stubGlobal('document', { addEventListener: () => {}, removeEventListener: () => {} });
    const loader = await import('../../src/motion/load-animate');
    loader.preloadMotion();
    expect(idle).toBeTypeOf('function');
    idle!();
    expect(typeof (await loader.loadMotion())).toBe('function');
    expect(loader.loadedAnimate()).not.toBeNull();
  });
});
