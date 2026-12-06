import { createHash } from 'node:crypto';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ALPHA_THRESHOLD, cleanAlpha, runStickers } from '../../src/art/pipeline/stickers.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const outDir = join(root, 'public', 'stickers');
const rawDir = process.env.STICKERS_SRC ?? join(root, 'assets', 'stickers');

// EXPERIENCE.md#stickers: the 10 stickers, the 7 display widths, 1x and 2x pixels.
const IDS = ['bloom', 'click-go', 'gogo', 'hello', 'move-it', 'nice', 'sweet', 'wow', 'yay', 'zoom'];
const CSS = [56, 64, 72, 96, 120, 160, 280];
const DENSITIES = [1, 2];
const expected = IDS.flatMap((id) => CSS.flatMap((css) => DENSITIES.map((d) => ({ id, css, d, file: `${id}-${css}@${d}x.webp` }))));

// Temp folders are disposable; on Windows sharp can still hold a handle for a moment.
const tidy = (dir: string) => {
  try {
    rmSync(dir, { recursive: true, force: true });
  } catch {
    /* left for the OS temp cleaner */
  }
};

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

    // A 127 inside a solid block is not removed by the erode alone (the erode would zero its neighbours either
    // way), so this pins the threshold's comparison: every pixel goes, because the 127 is dropped and its
    // 3x3 neighbourhood is eroded; a lower cut keeps the centre pixel.
    const holed = Uint8Array.from({ length: 25 }, (_, i) => (i === 12 ? 127 : 255));
    expect(Array.from(cleanAlpha(holed, 5, 5))).toEqual(new Array(25).fill(0));

    // Run the real pipeline on a synthetic raw sticker (CI has no assets/): a cream disc with a 1px dark rim
    // of full alpha (the fringe the erode must eat), a half-alpha haze ring and a speck outside.
    const synth = mkdtempSync(join(tmpdir(), 'synth-'));
    const synthOut = join(synth, 'out');
    const N = 200;
    const px = Buffer.alloc(N * N * 4);
    for (let y = 0; y < N; y++) {
      for (let x = 0; x < N; x++) {
        const d = Math.hypot(x - 99.5, y - 99.5);
        const o = (y * N + x) * 4;
        const [r, g, b, a] = d <= 78 ? [243, 230, 196, 255] : d <= 79 ? [20, 20, 60, 255] : d <= 82 ? [243, 230, 196, 60] : x === 5 && y === 5 ? [0, 0, 0, 90] : [0, 0, 0, 0];
        px.set([r, g, b, a], o);
      }
    }
    await sharp(px, { raw: { width: N, height: N, channels: 4 } }).png().toFile(join(synth, 'disc.png'));
    const files = await runStickers({ srcDir: synth, outDir: synthOut });
    expect(files).toHaveLength(CSS.length * DENSITIES.length);
    for (const f of files) {
      const { data } = await sharp(join(synthOut, f)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      let opaque = 0;
      let darkest = 255;
      for (let i = 0; i < data.length; i += 4) {
        expect(data[i + 3] === 0 || data[i + 3] === 255, `${f} alpha ${data[i + 3]}`).toBe(true);
        if (data[i + 3] === 255) {
          opaque++;
          darkest = Math.min(darkest, data[i]);
        }
      }
      expect(opaque, `${f} keeps the disc`).toBeGreaterThan(0);
      expect(darkest, `${f}: the dark 1px rim is eroded away`).toBeGreaterThan(200);
    }
    tidy(synth);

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
    let tmp = '';
    beforeAll(() => {
      tmp = mkdtempSync(join(tmpdir(), 'stickers-'));
    });
    afterAll(() => tidy(tmp));

    it('regenerates the committed files byte for byte', async () => {
      const written = await runStickers({ srcDir: rawDir, outDir: tmp });
      expect(written.sort()).toEqual(expected.map((e) => e.file).sort());
      const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');
      for (const f of written) expect(sha(join(tmp, f)), f).toBe(sha(join(outDir, f)));
    }, 120_000);
  });
});
