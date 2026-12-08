/**
 * Sticker pipeline (AD-9, E05-REQ-01..03). Author-time only: `npm run art:stickers`.
 * `npm run build` never reads assets/; the cleaned WebP files in public/stickers/ are committed.
 *
 * Per raw PNG in assets/stickers/ (1254px RGBA):
 *   1. threshold the alpha plane at ALPHA_THRESHOLD, then erode the mask 1px (3x3 min),
 *   2. resize to each display width x 1x and 2x (EXPERIENCE.md#stickers),
 *   3. threshold again, because resizing blends the hard edge into new half-alpha pixels,
 *   4. write public/stickers/<id>-<css>@<1x|2x>.webp.
 * Output alpha is only 0 or 255: one outline, no fringe (Pragnanz). No drop shadow; the cream
 * die-cut border is part of the art and stays.
 *
 * ALPHA_THRESHOLD = 128, tuned once on the 10 raw stickers (2026-12-06). Every value from 32 to 224
 * yields the same single silhouette per sticker (area moves < 0.3%). At 16 zoom.png keeps a stray
 * speck; at 250 the interior (alpha 224-254 noise) shatters into hundreds of pieces. 128 is the
 * midpoint, with the most margin to both failures, and matches AD-9.
 *
 * Deterministic: no clocks, no randomness; same PNGs in, same bytes out on the same sharp, libwebp and
 * CPU class. If another machine's SIMD paths change the bytes, regenerate and commit all 140 files together.
 * The raw folder lives in the main checkout only. From a worktree, point at it:
 *   STICKERS_SRC=D:/Projects/WebDesign/Blogsite/assets/stickers npm run art:stickers
 * STICKERS_OUT redirects the output folder (the tests run the script into a temp folder).
 * Relative imports with .ts extensions only, no enums (AD-9: Node type stripping).
 */
import { mkdirSync, readdirSync, realpathSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

export const ALPHA_THRESHOLD = 128;
export const CSS_SIZES = [56, 64, 72, 96, 120, 160, 280];
export const DENSITIES = [1, 2];
const WEBP = { quality: 85, alphaQuality: 100, effort: 4 };

const root = fileURLToPath(new URL('../../..', import.meta.url));

/** Threshold at ALPHA_THRESHOLD (>= keeps), then erode 1px: a pixel stays only if its 3x3 block is all kept. */
export function cleanAlpha(alpha: Uint8Array, width: number, height: number): Uint8Array {
  const mask = alpha.map((a) => (a >= ALPHA_THRESHOLD ? 1 : 0));
  const out = new Uint8Array(alpha.length);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let keep = 1;
      for (let dy = -1; dy <= 1 && keep; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height || !mask[ny * width + nx]) {
            keep = 0;
            break;
          }
        }
      }
      out[y * width + x] = keep ? 255 : 0;
    }
  }
  return out;
}

const withAlpha = (rgba: Uint8Array, alpha: Uint8Array) => {
  const out = Uint8Array.from(rgba);
  for (let i = 0; i < alpha.length; i++) out[i * 4 + 3] = alpha[i];
  return out;
};

/** Clean every PNG in srcDir and write its sizes into outDir. Returns the file names written. Every PNG is checked before
 *  anything is written, so a bad file leaves outDir untouched. */
export async function runStickers({ srcDir, outDir }: { srcDir: string; outDir: string }): Promise<string[]> {
  const pngs = readdirSync(srcDir).filter((f) => /\.png$/i.test(f)).sort();
  if (!pngs.length) throw new Error(`no sticker PNGs in ${srcDir}`);
  for (const png of pngs) {
    // Check the file as stored: ensureAlpha() would turn an RGB file into an opaque one, and resize(px, px) would crop a
    // non-square one, both without a word.
    const meta = await sharp(join(srcDir, png)).metadata();
    if (meta.channels !== 4 || !meta.hasAlpha || meta.width !== meta.height) {
      throw new Error(`${png}: expected a square RGBA image, got ${meta.width}x${meta.height} with ${meta.channels} channels`);
    }
  }
  mkdirSync(outDir, { recursive: true });
  const written: string[] = [];
  for (const png of pngs) {
    const id = basename(png, extname(png));
    const { data, info } = await sharp(join(srcDir, png)).raw().toBuffer({ resolveWithObject: true });
    const alpha = cleanAlpha(data.filter((_, i) => i % 4 === 3), info.width, info.height);
    const clean = withAlpha(data, alpha);
    for (const css of CSS_SIZES) {
      for (const density of DENSITIES) {
        const px = css * density;
        const small = await sharp(clean, { raw: { width: info.width, height: info.height, channels: 4 } })
          .resize(px, px, { kernel: 'lanczos3' })
          .raw()
          .toBuffer();
        const hard = withAlpha(small, small.filter((_, i) => i % 4 === 3).map((a) => (a >= ALPHA_THRESHOLD ? 255 : 0)));
        const file = `${id}-${css}@${density}x.webp`;
        await sharp(hard, { raw: { width: px, height: px, channels: 4 } })
          .webp(WEBP)
          .toFile(join(outDir, file));
        written.push(file);
      }
    }
  }
  return written;
}

// Run only as a script, not when a test imports it. realpath: argv[1] keeps junctions and drive-letter case.
if (process.argv[1] && realpathSync.native(resolve(process.argv[1])) === realpathSync.native(fileURLToPath(import.meta.url))) {
  const srcDir = process.env.STICKERS_SRC ?? join(root, 'assets', 'stickers');
  const outDir = process.env.STICKERS_OUT ?? join(root, 'public', 'stickers');
  const files = await runStickers({ srcDir, outDir });
  console.log(`art:stickers wrote ${files.length} files from ${srcDir} to ${outDir}`);
}
