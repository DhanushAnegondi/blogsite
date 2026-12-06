/**
 * Glyph pipeline (AD-10, E05-REQ-14). Author-time only: `npm run art:glyphs`.
 * `npm run build` never reads assets/; the JSON tables and licence texts in src/art/glyphs/ are committed.
 *
 * Two faces, both SIL OFL 1.1, extracted to the same table shape (units-per-em 1000, y down, baseline y = 0):
 *   - Alfa Slab One (printed QSL call signs, cover lettering): outlines from the TTF through opentype.js.
 *   - EMS Casual Hand (the pen that fills blanks): single-stroke paths from the SVG font.
 * Only CHARSET is kept: A-Z 0-9 space : . - / _ and the middle dot, which letter() uses for anything else.
 * Paths are absolute M L Q C Z with integer coordinates, so letter() can shift x without a path parser.
 *
 * Sources (fetched once into assets/fonts/, local and untracked; GLYPH_FONTS points elsewhere):
 *   AlfaSlabOne-Regular.ttf  google/fonts ofl/alfaslabone, last change fb839dd2 (v2.000, 2016-12-01)
 *   EMSCasualHand.svg        gitlab.com/oskay/svg-fonts fonts/EMS/ at 8c71f2d9 (2024-07-12)
 * The raw folder lives in the main checkout only. From a worktree, point at it:
 *   GLYPH_FONTS=D:/Projects/WebDesign/Blogsite/assets/fonts npm run art:glyphs
 * Deterministic: no clocks, no randomness; same fonts in, same bytes out.
 * Relative imports with .ts extensions only, no enums (AD-9: Node type stripping).
 */
import { mkdirSync, readFileSync, realpathSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
// @ts-expect-error opentype.js 2.0.0 ships no type declarations (typed below)
import opentypeJs from 'opentype.js';

export const CHARSET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 :.-/_\u00b7';

export type Glyph = { adv: number; d: string };
export type GlyphTable = {
  face: string;
  style: 'fill' | 'stroke';
  source: string;
  unitsPerEm: number;
  ascent: number;
  descent: number;
  glyphs: Record<string, Glyph>;
};

const root = fileURLToPath(new URL('../../..', import.meta.url));

// opentype.js 2.0.0 has no named ESM exports in Node either; type only what is used.
type PathCommand =
  | { type: 'M'; x: number; y: number }
  | { type: 'L'; x: number; y: number }
  | { type: 'Q'; x1: number; y1: number; x: number; y: number }
  | { type: 'C'; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { type: 'Z' };
type OtFont = {
  unitsPerEm: number;
  ascender: number;
  descender: number;
  charToGlyph(ch: string): { index: number; advanceWidth?: number; getPath(x: number, y: number, size: number): { commands: PathCommand[] } };
};
const opentype = opentypeJs as unknown as { parse(buf: ArrayBuffer): OtFont };

// -0 would print as "0" anyway; this keeps flipped zero coordinates from reading "-0" in a diff.
const int = (n: number) => Math.round(n) + 0;

/** One path command with its numbers, y already down. */
const cmd = (letter: string, nums: number[]) => letter + nums.map(int).join(' ');

/** Alfa Slab One from the TTF bytes. Outlines are quadratic (TrueType); opentype.js returns y down. */
export function alfaTable(ttf: Uint8Array, charset = CHARSET): GlyphTable {
  const font = opentype.parse(ttf.buffer.slice(ttf.byteOffset, ttf.byteOffset + ttf.byteLength) as ArrayBuffer);
  const glyphs: Record<string, Glyph> = {};
  for (const ch of charset) {
    const g = font.charToGlyph(ch);
    if (g.index === 0) throw new Error(`Alfa Slab One has no glyph for ${JSON.stringify(ch)}`);
    const parts = g.getPath(0, 0, font.unitsPerEm).commands.map((c) => {
      if (c.type === 'Z') return 'Z';
      if (c.type === 'M' || c.type === 'L') return cmd(c.type, [c.x, c.y]);
      if (c.type === 'Q') return cmd('Q', [c.x1, c.y1, c.x, c.y]);
      return cmd('C', [c.x1, c.y1, c.x2, c.y2, c.x, c.y]);
    });
    glyphs[ch] = { adv: int(g.advanceWidth ?? 0), d: parts.join('') };
  }
  return {
    face: 'Alfa Slab One',
    style: 'fill',
    source: 'google/fonts ofl/alfaslabone v2.000',
    unitsPerEm: font.unitsPerEm,
    ascent: int(font.ascender),
    descent: int(-font.descender),
    glyphs,
  };
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
const decode = (s: string) =>
  s.replace(/&#x([0-9a-f]+);|&#(\d+);|&(\w+);/gi, (m, hex, dec, name) =>
    hex ? String.fromCodePoint(parseInt(hex, 16)) : dec ? String.fromCodePoint(Number(dec)) : (ENTITIES[name] ?? m),
  );
const attr = (tag: string, name: string) => {
  // a leading space keeps `d=` from matching inside `horiz-adv-x=`-style names
  const m = new RegExp(`\\s${name}="([^"]*)"`).exec(tag);
  return m ? decode(m[1]) : undefined;
};

/** EMS Casual Hand from its SVG font: stroke paths, y up in the file, flipped here. */
export function emsTable(svg: string, charset = CHARSET): GlyphTable {
  const face = /<font-face\b[^>]*>/.exec(svg)?.[0] ?? '';
  const unitsPerEm = Number(attr(face, 'units-per-em'));
  const ascent = Number(attr(face, 'ascent'));
  const descent = -Number(attr(face, 'descent'));
  if (!unitsPerEm || !ascent || !descent) throw new Error('EMS Casual Hand: font-face lacks units-per-em, ascent or descent');
  const byChar = new Map<string, string>();
  for (const tag of svg.match(/<glyph\b[^>]*>/g) ?? []) {
    const u = attr(tag, 'unicode');
    if (u !== undefined && [...u].length === 1) byChar.set(u, tag);
  }
  const glyphs: Record<string, Glyph> = {};
  for (const ch of charset) {
    const tag = byChar.get(ch);
    if (!tag) throw new Error(`EMS Casual Hand has no glyph for ${JSON.stringify(ch)}`);
    const adv = Number(attr(tag, 'horiz-adv-x'));
    if (!Number.isFinite(adv)) throw new Error(`EMS Casual Hand: glyph ${JSON.stringify(ch)} has no advance`);
    const segs = [...(attr(tag, 'd') ?? '').matchAll(/([MLC])([^MLC]*)/g)].map(([, c, nums]) => ({
      c,
      n: (nums.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number),
    }));
    // The source's middle dot is drawn right of its own advance (ink 159..204, advance 144) and would sit on
    // the next letter. Any glyph whose ink centre lies outside its advance box is centred in it.
    const xs = segs.flatMap(({ n }) => n.filter((_, i) => i % 2 === 0));
    const mid = xs.length ? (Math.min(...xs) + Math.max(...xs)) / 2 : adv / 2;
    const dx = mid < 0 || mid > adv ? adv / 2 - mid : 0;
    const d = segs.map(({ c, n }) => cmd(c, n.map((v, i) => (i % 2 ? -v : v + dx)))).join('');
    glyphs[ch] = { adv: int(adv), d };
  }
  return { face: 'EMS Casual Hand', style: 'stroke', source: 'gitlab.com/oskay/svg-fonts fonts/EMS/EMSCasualHand.svg', unitsPerEm, ascent, descent: Math.abs(descent), glyphs };
}

/** The upstream notice, as in google/fonts ofl/coveredbyyourgrace/OFL.txt (no Reserved Font Name). EMS Casual Hand is a derivative of it. */
const EMS_COPYRIGHT = 'Copyright (c) 2010, Kimberly Geswein (kimberlygeswein.com)';

/** Licence text kept beside each table. The EMS file is OFL's blank template: the real copyright line replaces its placeholders, then the credits go on top. */
export const emsNotice = (svg: string, ofl: string) => {
  const meta = /<metadata>([\s\S]*?)<\/metadata>/.exec(svg)?.[1].trim().replace(/[ \t]+/g, ' ');
  const template = /^Copyright \(c\) <dates>[\s\S]*?(?=\n\nThis Font Software is licensed)/m;
  const text = ofl.replace(/\r\n/g, '\n');
  if (!template.test(text)) throw new Error('OFL-ems.txt: the template copyright block (Copyright (c) <dates>, ...) was not found, so no real notice can replace it');
  return `EMS Casual Hand, SVG font conversion of Covered By Your Grace, licensed under the SIL Open Font License 1.1.\n\n${meta}\n\n${'-'.repeat(59)}\n${text.replace(template, EMS_COPYRIGHT)}`;
};

export async function runGlyphs({ fontsDir, outDir }: { fontsDir: string; outDir: string }): Promise<string[]> {
  const read = (name: string) => readFileSync(join(fontsDir, name));
  const svg = read('EMSCasualHand.svg').toString('utf8');
  const files: Record<string, string> = {
    'alfa-slab.json': JSON.stringify(alfaTable(read('AlfaSlabOne-Regular.ttf'))) + '\n',
    'ems-casual-hand.json': JSON.stringify(emsTable(svg)) + '\n',
    'OFL-alfa-slab.txt': read('OFL-alfa.txt').toString('utf8'),
    'OFL-ems-casual-hand.txt': emsNotice(svg, read('OFL-ems.txt').toString('utf8')),
  };
  mkdirSync(outDir, { recursive: true });
  for (const [name, text] of Object.entries(files)) writeFileSync(join(outDir, name), text.replace(/\r\n/g, '\n'));
  return Object.keys(files);
}

// Run only as a script, not when a test imports it. realpath: argv[1] keeps junctions and drive-letter case.
if (process.argv[1] && realpathSync.native(resolve(process.argv[1])) === realpathSync.native(fileURLToPath(import.meta.url))) {
  const fontsDir = process.env.GLYPH_FONTS ?? join(root, 'assets', 'fonts');
  const outDir = join(root, 'src', 'art', 'glyphs');
  runGlyphs({ fontsDir, outDir }).then(
    (names) => console.log(`wrote ${names.join(', ')} to ${outDir}`),
    (err) => {
      console.error(String(err instanceof Error ? err.message : err));
      process.exitCode = 1;
    },
  );
}
