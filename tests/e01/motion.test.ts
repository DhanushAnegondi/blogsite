import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { gsap } from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
import { cubicBezier } from 'motion';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { registerSiteEase, SITE_EASE } from '../../src/motion/ease';
import { lockScroll, scrollToId, setLenis, unlockScroll } from '../../src/motion/scroll';
import { EASE } from '../../src/motion/tokens';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const sourceFiles = (dir: string): string[] =>
  readdirSync(path.join(root, dir)).flatMap((name) => {
    const rel = path.join(dir, name);
    if (statSync(path.join(root, rel)).isDirectory()) return sourceFiles(rel);
    return /\.(ts|tsx|js|mjs)$/.test(name) ? [rel] : [];
  });

// DESIGN.md motion.ease, copied here so editing EASE in tokens.ts makes the first test fail (the mutation check).
const DESIGN_CURVE = [0.23, 1, 0.32, 1] as const;
const SAMPLES = [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9];

/** A Lenis stand-in: only what the lock contract touches. */
const fakeLenis = () => {
  const lenis = { stopped: false, stop: () => void (lenis.stopped = true), start: () => void (lenis.stopped = false) };
  return lenis;
};
/** A document with just `documentElement.style`, for the no-Lenis branch. */
const stubDocument = () => {
  const style = { overflow: '' };
  vi.stubGlobal('document', { documentElement: { style } });
  return style;
};

describe('motion', () => {
  afterEach(() => {
    setLenis(null);
    vi.unstubAllGlobals();
  });

  it('site ease equals EASE', () => {
    registerSiteEase(gsap, CustomEase);
    const site = gsap.parseEase(SITE_EASE);
    const fromTokens = cubicBezier(...EASE);
    const fromDesign = cubicBezier(...DESIGN_CURVE);
    for (const t of SAMPLES) {
      expect(Math.abs(site(t) - fromTokens(t)), `t=${t} vs EASE`).toBeLessThan(0.001);
      expect(Math.abs(site(t) - fromDesign(t)), `t=${t} vs DESIGN.md`).toBeLessThan(0.001);
    }
    expect(SITE_EASE).toBe('site');
    // gsap.defaults() stores the parsed ease, so the default is the registered `site` function itself.
    expect(gsap.defaults().ease).toBe(site);
    expect(gsap.defaults().duration).toBe(0.4);
  });

  it('lockScroll is reference-counted', () => {
    stubDocument();
    const lenis = fakeLenis();
    setLenis(lenis);
    lockScroll();
    lockScroll();
    unlockScroll();
    expect(lenis.stopped, 'one of two locks still held').toBe(true);
    unlockScroll();
    expect(lenis.stopped, 'last unlock starts Lenis').toBe(false);
    unlockScroll(); // an extra unlock is ignored, the count never goes negative
    lockScroll();
    expect(lenis.stopped).toBe(true);
    unlockScroll();
    expect(lenis.stopped).toBe(false);
  });

  it('lockScroll without Lenis toggles html overflow', () => {
    const style = stubDocument();
    lockScroll();
    expect(style.overflow).toBe('hidden');
    lockScroll();
    unlockScroll();
    expect(style.overflow).toBe('hidden');
    unlockScroll();
    expect(style.overflow).toBe('');
  });

  it('a lock holds inline overflow hidden with Lenis too, so scrollbar-gutter keeps the page still (#142)', () => {
    const style = stubDocument();
    const lenis = fakeLenis();
    setLenis(lenis);
    lockScroll();
    expect(lenis.stopped).toBe(true);
    expect(style.overflow, 'Lenis lock: lenis.css overflow:clip ignores scrollbar-gutter, inline hidden does not').toBe('hidden');
    unlockScroll();
    expect(lenis.stopped).toBe(false);
    expect(style.overflow).toBe('');
  });

  it('html reserves the scrollbar gutter site-wide (#142)', () => {
    expect(read('app/globals.css')).toMatch(/html\s*\{[^}]*scrollbar-gutter:\s*stable/);
  });

  it('scrollToId reads a fresh Lenis limit before it scrolls (#147)', () => {
    const calls: string[] = [];
    const lenis = { ...fakeLenis(), resize: () => void calls.push('resize'), scrollTo: () => void calls.push('scrollTo') };
    setLenis(lenis);
    vi.stubGlobal('document', { getElementById: () => ({}) });
    vi.stubGlobal('location', { hash: '#probe' });
    expect(scrollToId('probe')).toBe(true);
    expect(calls, 'resize first: the cached limit is up to 250ms stale').toEqual(['resize', 'scrollTo']);
  });

  it('a lock survives Lenis arriving or leaving (reduced motion switched live)', () => {
    const style = stubDocument();
    lockScroll();
    const lenis = fakeLenis();
    setLenis(lenis);
    expect(lenis.stopped, 'Lenis created during a lock starts stopped').toBe(true);
    expect(style.overflow, 'html keeps the lock (gutter rule applies in both modes)').toBe('hidden');
    setLenis(null);
    expect(style.overflow, 'Lenis gone during a lock: html holds it').toBe('hidden');
    unlockScroll();
    expect(style.overflow).toBe('');
  });

  it('provider wiring follows AD-19', () => {
    const provider = read('src/motion/smooth-scroll.tsx');
    expect(provider).toMatch(/^['"]use client['"]/);
    expect(provider).toMatch(/autoRaf:\s*false/);
    expect(provider).toMatch(/syncTouch:\s*false/);
    expect(provider).toMatch(/gsap\.ticker\.add\(/);
    expect(provider).toMatch(/\.raf\(\s*\w+\s*\*\s*1000\s*\)/);
    expect(provider).toMatch(/gsap\.ticker\.lagSmoothing\(0\)/);
    expect(provider).toMatch(/\.on\(\s*['"]scroll['"],\s*ScrollTrigger\.update\s*\)/);
    expect(provider).toMatch(/import\s+['"]lenis\/dist\/lenis\.css['"]/);
    for (const mod of ['gsap', 'gsap/ScrollTrigger', 'gsap/CustomEase', 'lenis']) {
      expect(provider, `import('${mod}')`).toContain(`import('${mod}')`);
    }
    expect(read('app/layout.tsx')).toMatch(/<SmoothScroll\s*\/>/);
  });

  it('no scrollRestoration write, no window scroll listener in the motion runtime', () => {
    for (const file of [...sourceFiles('src/motion'), 'app/layout.tsx']) {
      const src = read(file);
      expect(src, file).not.toMatch(/scrollRestoration/);
      expect(src, file).not.toMatch(/(window|document)\.addEventListener\(\s*['"]scroll['"]/);
    }
  });

  it('the tooltip and the press lens add no scroll listener of their own (#143)', () => {
    for (const file of ['src/components/ui/press-lens.tsx', 'src/components/ui/tooltip/tooltip.tsx']) {
      const src = read(file);
      expect(src, file).not.toMatch(/addEventListener\(\s*['"]scroll['"]/);
      expect(src, file).toMatch(/onScrollStart\(/);
    }
  });

  it('the EASE_CSS comment says what it is for (#143)', () => {
    const tokens = read('src/motion/tokens.ts');
    expect(tokens).not.toMatch(/CustomEase\.create/);
    expect(tokens).toMatch(/CSS string/);
    expect(tokens).toMatch(/src\/motion\/ease\.ts/);
  });

  it('gsap and lenis never load statically (off the first paint)', () => {
    // A value import of these packages anywhere in app/ or src/ puts them in some route's first-load JS (AD-11).
    // Type-only imports are erased; the Lenis stylesheet is CSS, not JS.
    const staticImport = /^\s*import\s+(?!type\s)[^;]*?from\s+['"](gsap|lenis|@gsap\/react)(\/[^'"]*)?['"]/m;
    const sideEffect = /^\s*import\s+['"](gsap|lenis|@gsap\/react)(\/(?!dist\/lenis\.css)[^'"]*)?['"]/m;
    for (const file of [...sourceFiles('app'), ...sourceFiles('src')]) {
      const src = read(file);
      expect(src, file).not.toMatch(staticImport);
      expect(src, file).not.toMatch(sideEffect);
    }
  });

  it('anchors land at --anchor-offset', () => {
    const css = read('app/globals.css');
    expect(css).toMatch(/--anchor-offset:\s*\d+px;/);
    expect(css).toMatch(/h2[^{]*\{[^}]*scroll-margin-top:\s*var\(--anchor-offset\)/);
  });
});
