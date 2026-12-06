import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { ALPHA_THRESHOLD, cleanAlpha, runStickers } from '../../src/art/pipeline/stickers.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const outDir = join(root, 'public', 'stickers');
const rawDir = process.env.STICKERS_SRC ?? join(root, 'assets', 'stickers');

// EXPERIENCE.md#stickers: the 10 stickers, the 7 display widths, 1x and 2x pixels.
const IDS = ['bloom', 'click-go', 'gogo', 'hello', 'move-it', 'nice', 'sweet', 'wow', 'yay', 'zoom'];
const CSS = [56, 64, 72, 96, 120, 160, 280];
const DENSITIES = [1, 2];
const expected = IDS.flatMap((id) => CSS.flatMap((css) => DENSITIES.map((d) => ({ id, css, d, file: `${id}-${css}@${d}x.webp` }))));

const rgba = async (file: string) => {
  const { data, info } = await sharp(join(outDir, file)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return { data, width: info.width, height: info.height, channels: info.channels };
};

describe('stickers', () => {
  it('emits every size and density', async () => {
    const files = readdirSync(outDir).sort();
    expect(files).toEqual(expected.map((e) => e.file).sort());
    for (const e of expected) {
      const meta = await sharp(join(outDir, e.file)).metadata();
      expect([meta.format, meta.width, meta.height, meta.hasAlpha], e.file).toEqual(['webp', e.css * e.d, e.css * e.d, true]);
    }
  }, 60_000);

  it('alpha is thresholded', async () => {
    // Hand-derived fixture: 7x7 alpha plane. A 5x5 block (one pixel of alpha 128 inside), a speck of 127
    // outside, an edge pixel of 200 on the image border.
    const rows = [
      [0, 0, 0, 0, 0, 0, 0],
      [0, 255, 255, 255, 255, 255, 0],
      [0, 255, 255, 255, 255, 255, 0],
      [0, 255, 255, 128, 255, 255, 200],
      [0, 255, 255, 255, 255, 255, 0],
      [0, 255, 255, 255, 255, 255, 0],
      [127, 0, 0, 0, 0, 0, 0],
    ];
    const cleaned = cleanAlpha(Uint8Array.from(rows.flat()), 7, 7);
    // threshold: 127 -> 0, 128 -> kept. erode 1px: the 5x5 block shrinks to its inner 3x3; the border pixel goes.
    const want = rows.map((r, y) => r.map((_, x) => (x >= 2 && x <= 4 && y >= 2 && y <= 4 ? 255 : 0)));
    expect(Array.from(cleaned)).toEqual(want.flat());
    expect(ALPHA_THRESHOLD).toBe(128);

    // Every shipped output: no alpha in 1..threshold-1, and (Pragnanz) no half-alpha edge at all.
    for (const e of expected) {
      const { data, width, height } = await rgba(e.file);
      let fringe = 0;
      let half = 0;
      let opaque = 0;
      for (let i = 3; i < data.length; i += 4) {
        const a = data[i];
        if (a > 0 && a < ALPHA_THRESHOLD) fringe++;
        if (a > 0 && a < 255) half++;
        if (a === 255) opaque++;
      }
      expect(fringe, `${e.file} fringe pixels`).toBe(0);
      expect(half, `${e.file} half-alpha pixels`).toBe(0);
      expect(opaque / (width * height), `${e.file} is not blank`).toBeGreaterThan(0.2);
      expect(data[3], `${e.file} corner stays transparent`).toBe(0);
    }
  }, 60_000);

  // The raw PNGs are local and untracked, so CI cannot regenerate; it still checks the committed files above.
  const hasRaw = existsSync(rawDir) && readdirSync(rawDir).some((f) => f.endsWith('.png'));
  describe.skipIf(!hasRaw)('with the local raw stickers', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'stickers-'));
    afterAll(() => rmSync(tmp, { recursive: true, force: true }));

    it('regenerates the committed files byte for byte', async () => {
      const written = await runStickers({ srcDir: rawDir, outDir: tmp });
      expect(written.sort()).toEqual(expected.map((e) => e.file).sort());
      const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');
      for (const f of written) expect(sha(join(tmp, f)), f).toBe(sha(join(outDir, f)));
    }, 120_000);
  });
});
