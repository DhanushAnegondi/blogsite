import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { CHARSET, emsNotice, emsTable, runGlyphs } from '../../src/art/pipeline/glyphs.ts';
import { alfa, ems, letter } from '../../src/art/letter.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const glyphDir = join(root, 'src', 'art', 'glyphs');
// Source fonts are local and untracked (AD-9, assets/fonts/); CI has no copy, so the rebuild check skips there.
const fontsDir = process.env.GLYPH_FONTS ?? join(root, 'assets', 'fonts');
const haveFonts = existsSync(join(fontsDir, 'AlfaSlabOne-Regular.ttf')) && existsSync(join(fontsDir, 'EMSCasualHand.svg'));

const sumAdv = (text: string, face: typeof alfa) => [...text].reduce((n, ch) => n + face.glyphs[ch].adv, 0);

describe('glyphs', () => {
  it('tables cover the character set', () => {
    expect(CHARSET).toBe('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 :.-/_\u00b7');
    for (const [name, face] of [['alfa-slab', alfa], ['ems-casual-hand', ems]] as const) {
      expect(Object.keys(face.glyphs).sort(), name).toEqual([...CHARSET].sort());
      for (const ch of CHARSET) {
        const g = face.glyphs[ch];
        expect(Number.isInteger(g.adv) && g.adv > 0, `${name} advance of "${ch}"`).toBe(true);
        if (ch !== ' ') expect(g.d, `${name} outline of "${ch}"`).toMatch(/^M-?\d/);
        // letter() shifts x of absolute pairs only: any other command would break it
        expect(g.d, `${name} "${ch}" uses absolute M L Q C Z only`).toMatch(/^[MLQCZ\d\s,.-]*$/);
      }
    }
    expect([alfa.style, ems.style]).toEqual(['fill', 'stroke']);
  });

  it('ships both OFL licence texts beside the tables', () => {
    for (const f of ['OFL-alfa-slab.txt', 'OFL-ems-casual-hand.txt']) {
      expect(readFileSync(join(glyphDir, f), 'utf8'), f).toContain('SIL OPEN FONT LICENSE Version 1.1');
    }
    expect(readFileSync(join(glyphDir, 'OFL-alfa-slab.txt'), 'utf8')).toContain('Alfa Slab One Project Authors');
    expect(readFileSync(join(glyphDir, 'OFL-ems-casual-hand.txt'), 'utf8')).toContain('Kimberly Geswein');
  });

  it('the EMS licence file names the real copyright holder and keeps no template placeholders (#167)', () => {
    const ems = readFileSync(join(glyphDir, 'OFL-ems-casual-hand.txt'), 'utf8');
    // google/fonts ofl/coveredbyyourgrace/OFL.txt: no Reserved Font Name, so none is claimed here either
    expect(ems).toContain('Copyright (c) 2010, Kimberly Geswein (kimberlygeswein.com)');
    expect(ems).not.toMatch(/[<>]/);
    expect(ems).not.toContain('with Reserved Font Name');
  });

  it('emsNotice swaps the template copyright block for the upstream line, and refuses a file without one (#167)', () => {
    const tail = ['This Font Software is licensed under the SIL Open Font License, Version 1.1.', 'BODY', ''].join('\n');
    const template = [
      'Copyright (c) <dates>, <Copyright Holder> (<URL|email>),',
      'with Reserved Font Name <Reserved Font Name>.',
      'Copyright (c) <dates>, <additional Copyright Holder> (<URL|email>).',
      '',
      tail,
    ].join('\n');
    const svg = '<svg><metadata>\nDesigner:   Kimberly Geswein\n</metadata></svg>';
    const out = emsNotice(svg, template);
    expect(out).toContain('Designer: Kimberly Geswein');
    expect(out).toContain(`Copyright (c) 2010, Kimberly Geswein (kimberlygeswein.com)\n\n${tail}`);
    expect(out).not.toMatch(/[<>]/);
    expect(() => emsNotice(svg, `No template block here\n${tail}`)).toThrow(/template/);
  });

  it('keeps the JSON small', () => {
    for (const f of ['alfa-slab.json', 'ems-casual-hand.json']) {
      expect(statSync(join(glyphDir, f)).size, f).toBeLessThan(24 * 1024);
    }
  });

  it('reads an EMS SVG font: y flipped, numbers rounded, advances rounded', () => {
    const svg = `<font id="T" horiz-adv-x="378"><font-face units-per-em="1000" ascent="800" descent="-200" />
      <glyph unicode="A" glyph-name="A" horiz-adv-x="592.4" d="M 10 20 L 30.4 40.6 C 1 2 3 4 5 6" />
      <glyph unicode=" " glyph-name="space" horiz-adv-x="378" /></font>`;
    const t = emsTable(svg, 'A ');
    expect(t.unitsPerEm).toBe(1000);
    expect([t.ascent, t.descent]).toEqual([800, 200]);
    expect(t.glyphs.A).toEqual({ adv: 592, d: 'M10 -20L30 -41C1 -2 3 -4 5 -6' });
    expect(t.glyphs[' ']).toEqual({ adv: 378, d: '' });
  });

  it.skipIf(!haveFonts)('rebuilds byte-identical from the source fonts, twice', async () => {
    const out1 = mkdtempSync(join(tmpdir(), 'glyphs-a-'));
    const out2 = mkdtempSync(join(tmpdir(), 'glyphs-b-'));
    try {
      await runGlyphs({ fontsDir, outDir: out1 });
      await runGlyphs({ fontsDir, outDir: out2 });
      for (const f of ['alfa-slab.json', 'ems-casual-hand.json', 'OFL-alfa-slab.txt', 'OFL-ems-casual-hand.txt']) {
        const a = readFileSync(join(out1, f));
        expect(a.equals(readFileSync(join(out2, f))), `${f} twice`).toBe(true);
        expect(a.equals(readFileSync(join(glyphDir, f))), `${f} matches committed`).toBe(true);
      }
    } finally {
      rmSync(out1, { recursive: true, force: true });
      rmSync(out2, { recursive: true, force: true });
    }
  });
});

describe('letter', () => {
  it('lays out advances', () => {
    for (const face of [alfa, ems]) {
      const r = letter('SDE-1', face);
      expect(r.width).toBe(sumAdv('SDE-1', face));
      expect(r.d).toMatch(/^M/);
      expect(r.d.length).toBeGreaterThan(40);
    }
    // glyph n+1 starts exactly one advance after glyph n: shifting the string shifts every x by the advance
    const one = letter('S', alfa);
    const two = letter('SS', alfa);
    expect(two.width).toBe(2 * alfa.glyphs.S.adv);
    const firstXs = [...one.d.matchAll(/M(-?[\d.]+)/g)].map((m) => Number(m[1]));
    const secondHalf = two.d.slice(one.d.length);
    const shifted = [...secondHalf.matchAll(/M(-?[\d.]+)/g)].map((m) => Number(m[1]));
    expect(shifted.map((x) => x - alfa.glyphs.S.adv)).toEqual(firstXs);
  });

  it('scales with size: default is the face em, width = sum of advances x size / em', () => {
    const r = letter('KDK-8942', alfa, 100);
    expect(r.width).toBeCloseTo((sumAdv('KDK-8942', alfa) * 100) / alfa.unitsPerEm, 6);
    expect(r.height).toBeCloseTo(((alfa.ascent + alfa.descent) * 100) / alfa.unitsPerEm, 6);
    expect(r.baseline).toBeCloseTo((alfa.ascent * 100) / alfa.unitsPerEm, 6);
  });

  it('folds unknown characters', () => {
    const dot = letter('\u00b7', alfa);
    for (const bad of ['\u20ac', '#', '\u00e9', '\u{1F600}']) {
      const r = letter(`A${bad}B`, alfa);
      const parts = [...bad].length;
      expect(r.width, bad).toBe(sumAdv('A', alfa) + parts * alfa.glyphs['\u00b7'].adv + sumAdv('B', alfa));
    }
    expect(letter('A\u20acB', alfa).d).toBe(letter('A\u00b7B', alfa).d);
    expect(dot.d.length).toBeGreaterThan(0);
  });

  it('treats lowercase as its capital', () => {
    expect(letter('sde-1', ems)).toEqual(letter('SDE-1', ems));
  });

  it('draws one path per string and no text node', () => {
    for (const face of [alfa, ems]) {
      const r = letter('SDE-1 8942', face);
      expect(typeof r.d).toBe('string');
      expect(r.d).not.toMatch(/[<>"]/);
      expect(r.d).toMatch(/^[MLQCZ\d\s,.-]*$/);
    }
    expect(letter('', alfa)).toMatchObject({ d: '', width: 0 });
  });

  it('rejects a size that cannot be drawn (#168)', () => {
    for (const bad of [0, -5, Number.NaN, Infinity, -Infinity]) {
      expect(() => letter('A', alfa, bad), `alfa ${bad}`).toThrow(RangeError);
      expect(() => letter('A', ems, bad), `ems ${bad}`).toThrow(RangeError);
    }
    expect(() => letter('A', alfa, 0)).toThrow(/size.*0/);
    // the callers' sizes are unchanged: the default em, 48, and a small positive fraction
    expect(letter('A', alfa).width).toBe(alfa.glyphs.A.adv);
    expect(letter('A', alfa, 48).width).toBeCloseTo((alfa.glyphs.A.adv * 48) / alfa.unitsPerEm, 6);
    expect(letter('A', alfa, 0.5).d).toMatch(/^M/);
  });

  it('keeps the middle dot (the fold glyph) inside its own advance in both faces', () => {
    for (const face of [alfa, ems]) {
      const xs = face.glyphs['·'].d.match(/-?\d+/g)!.map(Number).filter((_, i) => i % 2 === 0);
      const mid = (Math.min(...xs) + Math.max(...xs)) / 2;
      expect(mid, face.face).toBeGreaterThan(0);
      expect(mid, face.face).toBeLessThan(face.glyphs['·'].adv);
    }
  });

  it('keeps every drawn glyph within a sane box around its advance', () => {
    // Catches a flipped or mis-offset table: the ink of "SDE-1" must sit near the baseline box of the face.
    for (const face of [alfa, ems]) {
      const nums = letter('SDE-1', face).d.match(/-?\d+(\.\d+)?/g)!.map(Number);
      const ys = nums.filter((_, i) => i % 2 === 1);
      expect(Math.min(...ys)).toBeGreaterThan(-(face.ascent * 1.3));
      expect(Math.max(...ys)).toBeLessThan(face.descent * 1.3 + 1);
    }
  });
});

