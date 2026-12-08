/**
 * The colour and dot work behind the covers (AD-9, E05-REQ-08). Pure functions on typed arrays, no files, no randomness:
 * the same input gives the same bytes. Relative imports with .ts extensions only, no enums (Node type stripping).
 *
 * Inks are exactly ink #2b2b2b, cream #f3e6c4, the series stock and at most one taste.md fill (design.md, colours).
 * Nothing here blends two colours: every output pixel is one palette entry, so the WebP is written lossless.
 */
export type Rgb = readonly [number, number, number];

export const INK = '#2b2b2b';
export const CREAM = '#f3e6c4';
/** Series stock per Series.stock (design.md series-stock). */
export const STOCK_HEX = { orange: '#ff7a1a', lime: '#b4d353', cyan: '#6fe6ea', mustard: '#f0c232' } as const;
/** The nine taste.md fills (stickers section). */
export const FILL_HEX = {
  lilac: '#c3a6e8',
  orange: '#ff7a1a',
  pink: '#ff6f9a',
  lime: '#b4d353',
  cyan: '#6fe6ea',
  butter: '#f1e7a8',
  violet: '#7a5ea0',
  red: '#ef4b4b',
  mustard: '#f0c232',
} as const;

export const rgb = (hex: string): Rgb => [parseInt(hex.slice(1, 3), 16), parseInt(hex.slice(3, 5), 16), parseInt(hex.slice(5, 7), 16)];

const CREAM_TOO_CLOSE = 60;
const dist2 = (r: number, g: number, b: number, c: Rgb) => (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2;

/**
 * The one fill a sticker's cover uses: the taste.md fill most of its saturated pixels are nearest to, never the stock
 * (a fill the colour of the ground would melt into it). Ties go to the earlier name. null when nothing is saturated, or when
 * the winner is butter: it sits 28 away from cream, so the two would speckle each other at every edge; cream carries it.
 * `rgba` is 4 bytes per pixel; only opaque pixels count.
 */
export function pickFill(rgba: Uint8Array, stockHex: string): string | null {
  const names = Object.keys(FILL_HEX) as (keyof typeof FILL_HEX)[];
  const counts = new Map<string, number>();
  for (let i = 0; i < rgba.length; i += 4) {
    const [r, g, b, a] = [rgba[i], rgba[i + 1], rgba[i + 2], rgba[i + 3]];
    if (a < 255 || Math.max(r, g, b) - Math.min(r, g, b) < 60) continue;
    let best = names[0];
    let bestD = Infinity;
    for (const n of names) {
      const d = dist2(r, g, b, rgb(FILL_HEX[n]));
      if (d < bestD) [best, bestD] = [n, d];
    }
    counts.set(best, (counts.get(best) ?? 0) + 1);
  }
  let pick: string | null = null;
  let most = 0;
  for (const n of names) {
    const hex = FILL_HEX[n];
    const c = counts.get(n) ?? 0;
    if (hex !== stockHex && c > most) [pick, most] = [hex, c];
  }
  if (pick && dist2(...rgb(pick), rgb(CREAM)) < CREAM_TOO_CLOSE ** 2) return null;
  return pick;
}

/** For each opaque pixel the index of its nearest palette colour; 255 for transparent pixels. */
export function nearestIndex(rgba: Uint8Array, palette: readonly Rgb[]): Uint8Array {
  const out = new Uint8Array(rgba.length / 4);
  for (let p = 0; p < out.length; p++) {
    const i = p * 4;
    if (rgba[i + 3] < 128) {
      out[p] = 255;
      continue;
    }
    let best = 0;
    let bestD = Infinity;
    palette.forEach((c, k) => {
      const d = dist2(rgba[i], rgba[i + 1], rgba[i + 2], c);
      if (d < bestD) [best, bestD] = [k, d];
    });
    out[p] = best;
  }
  return out;
}

/**
 * The printed shadow: a halftone of dots on the ground, only where the object's own shadow would fall. Light comes
 * from the upper left, so the shadow runs right and down. A ground pixel at distance k (1..reach) along that line
 * from the object gets a dot when it lies inside the dot of a 45-degree screen whose radius shrinks with k: big dots
 * by the object, none at `reach`. Nothing is drawn on the object or on the lit side.
 * `alpha` is 0 or 255 per pixel. Returns 1 where a dot is.
 */
export function halftoneShadow(alpha: Uint8Array, width: number, height: number, { reach, pitch }: { reach: number; pitch: number }): Uint8Array {
  const ux = 0.82;
  const uy = 0.57;
  const out = new Uint8Array(alpha.length);
  const cos = Math.SQRT1_2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (alpha[y * width + x]) continue;
      let k = 0;
      for (let s = 1; s <= reach; s++) {
        const sx = Math.round(x - s * ux);
        const sy = Math.round(y - s * uy);
        if (sx >= 0 && sy >= 0 && sx < width && sy < height && alpha[sy * width + sx]) {
          k = s;
          break;
        }
      }
      if (!k) continue;
      const coverage = 1 - (k - 1) / reach; // 1 at the object's edge, towards 0 at the reach
      // 45-degree dot screen: rotate into cell units, measure the distance to the nearest cell centre
      const u = (x + y) * cos / pitch;
      const v = (y - x) * cos / pitch;
      const d = Math.hypot(u - Math.round(u), v - Math.round(v));
      if (d < 0.56 * Math.sqrt(coverage)) out[y * width + x] = 1;
    }
  }
  return out;
}

// 8x8 Bayer matrix, built once, thresholds in (0,1)
const BAYER = (() => {
  let m = [[0]];
  while (m.length < 8) {
    const n = m.length;
    const next = Array.from({ length: n * 2 }, () => new Array<number>(n * 2).fill(0));
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const v = m[y][x] * 4;
        next[y][x] = v;
        next[y][x + n] = v + 2;
        next[y + n][x] = v + 3;
        next[y + n][x + n] = v + 1;
      }
    }
    m = next;
  }
  return m.map((row) => row.map((v) => (v + 0.5) / 64));
})();

/**
 * Ordered dither of a greyscale plane (0 dark .. 255 light) onto `levels` palette steps, dark to light: each pixel is
 * the step below or above its tone, chosen by the 8x8 Bayer threshold at its position. Returns the step index per pixel.
 */
export function orderedDither(grey: Uint8Array, width: number, height: number, levels: number): Uint8Array {
  const out = new Uint8Array(grey.length);
  const top = levels - 1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const t = (grey[y * width + x] / 255) * top;
      const lo = Math.min(Math.floor(t), top - 1);
      out[y * width + x] = lo + (t - lo > BAYER[y & 7][x & 7] ? 1 : 0);
    }
  }
  return out;
}
