/**
 * letter(): lay a string out as ONE SVG path from a glyph table (AD-10, E05-REQ-14).
 * Pure and dependency-free, so it runs the same on the server, in the browser (the 404 card) and in the
 * author-time art scripts. Draw the result as a <path> inside a role="img" object with an aria-label;
 * no text node ever uses these faces (INV-13).
 *
 * - Pen x moves by each glyph's advance; the result's width is the sum of advances (times size / em).
 * - Any character outside the table, after upper-casing, becomes the middle dot (one per code point).
 * - Coordinates: x runs right from 0, y is down from the baseline (y = 0), so ink sits at negative y.
 *   Draw it in a viewBox of `0 ${-baseline} ${width} ${height}`.
 * - style 'fill' (Alfa Slab One) is a filled outline; 'stroke' (EMS Casual Hand) is a pen line: stroke it, no fill.
 * Relative imports with .ts extensions only, no enums (AD-9: Node type stripping).
 */
import alfaJson from './glyphs/alfa-slab.json' with { type: 'json' };
import emsJson from './glyphs/ems-casual-hand.json' with { type: 'json' };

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
export const alfa: GlyphTable = alfaJson as GlyphTable;
export const ems: GlyphTable = emsJson as GlyphTable;

type Lettering = {
  /** One SVG path string; empty for an empty text. */
  d: string;
  /** Sum of glyph advances, scaled to `size`. */
  width: number;
  /** Ascent plus descent of the face, scaled to `size`. */
  height: number;
  /** Distance from the top of the box to the baseline, scaled to `size`. */
  baseline: number;
  style: GlyphTable['style'];
};

const FALLBACK = '\u00b7';
const NUMBER = /[MLQCZ]|-?\d+(?:\.\d+)?/g;
// Two decimals keep the path small and the same string on every engine.
const round = (n: number) => String(Math.round(n * 100) / 100 + 0);

/** `size` is the em height in output units (finite, above 0, else RangeError); the default is the face's own units, so width is the raw advance sum. */
export function letter(text: string, face: GlyphTable, size: number = face.unitsPerEm): Lettering {
  // Zero, negative, NaN or infinite sizes give a path nothing can draw; a computed ratio gone wrong must not go blank unseen.
  if (!Number.isFinite(size) || size <= 0) throw new RangeError(`letter(): size must be a finite number above 0, got ${size}`);
  const k = size / face.unitsPerEm;
  let pen = 0;
  let d = '';
  for (const raw of text.toUpperCase()) {
    const glyph = face.glyphs[raw] ?? face.glyphs[FALLBACK];
    // Tokens are a command letter or a number; numbers alternate x, y in absolute M L Q C pairs.
    let i = 0;
    d += glyph.d.replace(NUMBER, (tok) => (/[A-Z]/.test(tok) ? ((i = 0), tok) : round((i++ % 2 ? Number(tok) : pen + Number(tok)) * k)));
    pen += glyph.adv;
  }
  return { d, width: pen * k, height: (face.ascent + face.descent) * k, baseline: face.ascent * k, style: face.style };
}
