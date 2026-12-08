// #306 (ruling L7): a fixed-colour image cannot reach 4.5:1 on both themes with a transparent ground, so the attention figure draws its own
// opaque plate and every label fill reaches 4.5:1 on that plate and on every heat-map cell composited over it. The plate is opaque, so
// the pairs are the same in the light and the dark theme.
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';

const svg = readFileSync(new URL('../../public/writing/attention-rebuilt/01-scaled-dot-product.svg', import.meta.url), 'utf8');
type Rgb = [number, number, number];

const hex = (h: string): Rgb => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as Rgb;
const lum = ([r, g, b]: Rgb) => {
  const [R, G, B] = [r, g, b].map((v) => ((v /= 255) <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * R + 0.7152 * G + 0.0722 * B;
};
const ratio = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// The distinct RGBA values of one 8-bit RGBA PNG (matplotlib's heat-map cells): inflate, undo the five scanline filters.
function pngColours(b64: string): Set<string> {
  const png = Buffer.from(b64.replace(/\s/g, ''), 'base64');
  const w = png.readUInt32BE(16);
  const h = png.readUInt32BE(20);
  expect([png[24], png[25], png[28]]).toEqual([8, 6, 0]); // 8-bit RGBA, not interlaced
  const idat: Buffer[] = [];
  for (let at = 8; at < png.length; at += 12 + png.readUInt32BE(at)) if (png.toString('latin1', at + 4, at + 8) === 'IDAT') idat.push(png.subarray(at + 8, at + 8 + png.readUInt32BE(at)));
  const raw = inflateSync(Buffer.concat(idat));
  const stride = w * 4;
  const px = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const type = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const v = raw[y * (stride + 1) + 1 + i];
      const a = i >= 4 ? px[y * stride + i - 4] : 0;
      const b = y ? px[(y - 1) * stride + i] : 0;
      const c = i >= 4 && y ? px[(y - 1) * stride + i - 4] : 0;
      const p = a + b - c;
      const paeth = Math.abs(p - a) <= Math.abs(p - b) && Math.abs(p - a) <= Math.abs(p - c) ? a : Math.abs(p - b) <= Math.abs(p - c) ? b : c;
      px[y * stride + i] = (v + [0, a, b, (a + b) >> 1, paeth][type]) & 255;
    }
  }
  const out = new Set<string>();
  for (let i = 0; i < px.length; i += 4) out.add(`${px[i]},${px[i + 1]},${px[i + 2]},${px[i + 3]}`);
  return out;
}

const plateStyle = svg.match(/<g id="patch_1">\s*<path[^>]*style="([^"]*)"/)?.[1] ?? '';
const plate = /fill: (#[0-9a-f]{6})\b/i.exec(plateStyle)?.[1];
const labels = [...svg.matchAll(/<text style="[^"]*fill: (#[0-9a-f]{6})"[^>]*>([^<]*)<\/text>/gi)].map((m) => ({ fill: m[1], text: m[2] }));
const cells = new Set<string>();
for (const m of svg.matchAll(/<image xlink:href="data:image\/png;base64,([^"]*)"/g)) pngColours(m[1]).forEach((c) => cells.add(c));

describe('attention figure labels (issue 306)', () => {
  it('draws an opaque plate behind everything, so the page behind it does not matter', () => {
    expect(plate).toBeTruthy();
    expect(plateStyle).not.toMatch(/fill-opacity|opacity/);
  });

  it('has at least 50 labels, and the heat-map cells are read (a minimum count, so zero samples fail)', () => {
    expect(labels.length).toBeGreaterThanOrEqual(50);
    expect(cells.size).toBeGreaterThanOrEqual(2);
  });

  it('gives every label a fill of at least 4.5:1 on the plate and on every cell over the plate', () => {
    const ground = hex(plate ?? '#000000');
    const worst: Record<string, number> = {};
    for (const { fill, text } of labels) {
      const f = hex(fill);
      let min = ratio(f, ground);
      for (const c of cells) {
        const [r, g, b, a] = c.split(',').map(Number);
        const over = [r, g, b].map((v, i) => (v * a + ground[i] * (255 - a)) / 255) as Rgb;
        min = Math.min(min, ratio(f, over));
      }
      worst[`${fill} (${text})`] = Math.round(min * 100) / 100;
      expect(min, `label "${text}" fill ${fill}`).toBeGreaterThanOrEqual(4.5);
    }
    console.log(`plate ${plate}; ${cells.size} cell colours; worst ratio per label fill:`, JSON.stringify(Object.fromEntries(Object.entries(worst).sort((x, y) => x[1] - y[1]).slice(0, 3))));
  });
});
