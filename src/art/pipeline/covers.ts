/**
 * Cover generator (AD-9, E05-REQ-08/09/13/16/20). Author-time only: `npm run art:covers [-- --slug <slug>]`.
 * `npm run build` never runs it; the WebP files in public/covers/ are committed.
 *
 * Per Article in content/writing/ it writes public/covers/<slug>@1x.webp and @2x.webp, 4:5 (280x350 and 560x700, the
 * largest cover size; CSS scales it down for the other three). Two sources:
 *   - `cover: sticker` (no outside image): the Article's cleaned sticker from public/stickers/ on its series stock.
 *   - `cover: <manifest id>`: that entry of content/covers/manifest.json, dithered. The entry must be `rights: cleared`
 *     (and `licence: checked` when it is a Flickr photo) or the script stops and names the entry. Nothing is written
 *     for a refused cover, and a refusal never falls back to the sticker: the author asked for that image.
 *
 * The look (taste.md, 2026-12-05 cover move): a flat series-stock ground, ONE object that bleeds off two edges (left and
 * bottom), a halftone shadow only on the side away from the light, a cream caption plate set in Alfa Slab One with the
 * series name, and a 6px cream die-cut border. The sticker's fill is printed a hair off register: its fill layer sits
 * 1 css px right and down of the ink, so the stock shows through on the lit side of each ink line.
 * Colours: ink, cream, the stock and at most one taste.md fill, nothing in between (see dither.ts), so the WebP is lossless.
 * Rounded corners are the Cover component's job (CSS); the file is a plain rectangle.
 *
 * Deterministic: the only variation between Articles is the object's tilt (-9..+9 degrees) taken from a hash of the slug.
 * Env overrides (tests use them): COVERS_CONTENT, COVERS_MANIFEST, COVERS_SRC (images folder, default assets/covers,
 * local and untracked), COVERS_OUT, STICKERS_DIR.
 * Relative imports with .ts extensions only, no enums (Node type stripping).
 */
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync } from 'node:fs';
import { basename, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import matter from 'gray-matter';
import yaml from 'js-yaml';
import sharp from 'sharp';
import { z } from 'zod';
import { alfa, letter } from '../letter.ts';
import { STICKER_IDS } from '../../content/schema/article.ts';
import { parseManifest, whyRefused, type CoverEntry } from '../../content/schema/manifest.ts';
import { STOCKS } from '../../content/schema/series.ts';
import { CREAM, FILL_HEX, INK, STOCK_HEX, halftoneShadow, nearestIndex, orderedDither, pickFill, rgb, type Rgb } from './dither.ts';

export const COVER_W = 280;
export const COVER_H = 350;
export const DENSITIES = [1, 2];
const BORDER = 6; // css px of cream die-cut border
const PLATE = 30; // css px, caption plate height inside the border
const RULE = 2; // css px, ink rule under the plate
const WEBP = { lossless: true, effort: 6 };

const root = fileURLToPath(new URL('../../..', import.meta.url));

/** A cover that cannot be made. The message names the Article file or the manifest entry id. */
export class CoverError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CoverError';
  }
}

export type CoverPaths = { contentDir: string; manifestPath: string; imagesDir: string; stickersDir: string; outDir: string };

const frontmatter = z
  .object({ series: z.string().min(1), sticker: z.enum(STICKER_IDS), cover: z.string().min(1) })
  .loose();
const seriesFront = z.object({ title: z.string().min(1), stock: z.enum(STOCKS) }).loose();

const matterOptions = { engines: { yaml: (text: string) => yaml.load(text, { schema: yaml.CORE_SCHEMA }) as object } };
const read = <T extends z.ZodType>(file: string, schema: T): z.infer<T> => {
  const parsed = schema.safeParse(matter(readFileSync(file, 'utf8'), matterOptions).data);
  if (!parsed.success) {
    const issue = parsed.error.issues[0];
    throw new CoverError(`${file}: field "${issue.path.join('.') || 'frontmatter'}": ${issue.message}`);
  }
  return parsed.data;
};

type Article = { slug: string; file: string; series: string; sticker: (typeof STICKER_IDS)[number]; cover: string };

function readArticles(contentDir: string): Article[] {
  const dir = join(contentDir, 'writing');
  if (!existsSync(dir)) throw new CoverError(`${dir}: folder does not exist`);
  return readdirSync(dir)
    .filter((f) => /\.mdx?$/.test(f) && !f.startsWith('.'))
    .sort()
    .map((f) => ({ slug: basename(f, extname(f)), file: join(dir, f), ...read(join(dir, f), frontmatter) }));
}

const hashOf = (text: string) => createHash('sha1').update(text).digest().readUInt32BE(0);

/** Decode a file to raw pixels. */
async function decode(file: string, channels: 3 | 4) {
  const img = sharp(file);
  const { data, info } = await (channels === 4 ? img.ensureAlpha() : img.removeAlpha()).raw().toBuffer({ resolveWithObject: true });
  return { data: new Uint8Array(data), width: info.width, height: info.height };
}

/** Alpha plane of an SVG path drawn at the given pixel size: 255 where covered at least half, else 0 (no soft edge). */
async function rasterMask(d: string, x: number, y: number, w: number, h: number): Promise<Uint8Array> {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><path transform="translate(${x} ${y})" d="${d}" fill="#000"/></svg>`;
  const { data } = await sharp(Buffer.from(svg)).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const out = new Uint8Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = data[i * 4 + 3] >= 128 ? 255 : 0;
  return out;
}

class Canvas {
  readonly px: Uint8Array;
  readonly w: number;
  readonly h: number;
  constructor(w: number, h: number, ground: Rgb) {
    this.w = w;
    this.h = h;
    this.px = new Uint8Array(w * h * 3);
    for (let i = 0; i < w * h; i++) this.px.set(ground, i * 3);
  }
  set(x: number, y: number, c: Rgb) {
    if (x >= 0 && y >= 0 && x < this.w && y < this.h) this.px.set(c, (y * this.w + x) * 3);
  }
  rect(x0: number, y0: number, x1: number, y1: number, c: Rgb) {
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) this.set(x, y, c);
  }
}

/** Plate, rule and border, drawn last so the object runs under them (it bleeds off the inner edge, not the file). */
async function frame(cv: Canvas, d: number, caption: string) {
  const { w, h } = cv;
  const b = BORDER * d;
  const plateH = PLATE * d;
  const cream = rgb(CREAM);
  cv.rect(b, b, w - b, b + plateH, cream);
  cv.rect(b, b + plateH, w - b, b + plateH + RULE * d, rgb(INK));
  // one line of Alfa Slab One, as large as fits the plate and its width
  const unit = letter(caption, alfa, 100);
  const size = Math.min(plateH * 0.66, ((w - 2 * b - 16 * d) / (unit.width || 1)) * 100);
  const text = letter(caption, alfa, size);
  // caps are about 0.7 em tall: centre them on the plate, not the font box
  const ink = await rasterMask(text.d, Math.round(b + 8 * d), Math.round(b + plateH / 2 + 0.35 * size), w, h);
  for (let i = 0; i < ink.length; i++) if (ink[i]) cv.px.set(rgb(INK), i * 3);
  cv.rect(0, 0, w, b, cream);
  cv.rect(0, h - b, w, h, cream);
  cv.rect(0, 0, b, h, cream);
  cv.rect(w - b, 0, w, h, cream);
}

/** The sticker on its stock: returns the finished canvas. */
async function stickerCover(article: Article, stockHex: string, caption: string, paths: CoverPaths, d: number): Promise<Canvas> {
  const w = COVER_W * d;
  const h = COVER_H * d;
  const cv = new Canvas(w, h, rgb(stockHex));
  const file = join(paths.stickersDir, `${article.sticker}-${COVER_W}@${d}x.webp`);
  if (!existsSync(file)) throw new CoverError(`${article.file}: sticker "${article.sticker}" has no cleaned file ${file}: run npm run art:stickers`);
  const src = await decode(file, 4);
  const fillHex = pickFill(src.data, stockHex);
  const palette: Rgb[] = [rgb(INK), rgb(CREAM), ...(fillHex ? [rgb(fillHex)] : [])];

  // tilt by a hash of the slug, then a hard 0/255 alpha again (rotation blends the edge)
  const tilt = (hashOf(article.slug) % 19) - 9;
  const rotated = await sharp(Buffer.from(src.data), { raw: { width: src.width, height: src.height, channels: 4 } })
    .rotate(tilt, { background: { r: 0, g: 0, b: 0, alpha: 0 } })
    .raw()
    .toBuffer({ resolveWithObject: true });
  const rw = rotated.info.width;
  const rh = rotated.info.height;
  const pix = new Uint8Array(rotated.data);
  const cls = nearestIndex(pix, palette);

  // where the object really is, so the bleed is measured from its ink and not from the empty margin of the file
  let [minX, minY, maxX, maxY] = [rw, rh, -1, -1];
  for (let p = 0; p < cls.length; p++) {
    if (cls[p] === 255) continue;
    const [x, y] = [p % rw, Math.floor(p / rw)];
    [minX, minY, maxX, maxY] = [Math.min(minX, x), Math.min(minY, y), Math.max(maxX, x), Math.max(maxY, y)];
  }
  // bleed off the left edge by 5% of the object's width and off the bottom by 4% of its height: enough that the object
  // clearly runs out of the frame, little enough that the sticker's lettering stays readable
  const ox = -Math.round((maxX - minX + 1) * 0.05) - minX;
  const oy = h + Math.round((maxY - minY + 1) * 0.04) - (maxY + 1);

  // the object's mask on the canvas, for the shadow
  const mask = new Uint8Array(w * h);
  for (let p = 0; p < cls.length; p++) {
    if (cls[p] === 255) continue;
    const x = (p % rw) + ox;
    const y = Math.floor(p / rw) + oy;
    if (x >= 0 && y >= 0 && x < w && y < h) mask[y * w + x] = 255;
  }
  const dots = halftoneShadow(mask, w, h, { reach: 22 * d, pitch: 4 * d });
  const ink = rgb(INK);
  for (let i = 0; i < dots.length; i++) if (dots[i]) cv.px.set(ink, i * 3);

  // three print passes: fill (off register), then cream, then ink on top
  const reg = d;
  const pass = (which: number, dx: number, dy: number, c: Rgb) => {
    for (let p = 0; p < cls.length; p++) if (cls[p] === which) cv.set((p % rw) + ox + dx, Math.floor(p / rw) + oy + dy, c);
  };
  if (fillHex) pass(2, reg, reg, rgb(fillHex));
  pass(1, 0, 0, rgb(CREAM));
  pass(0, 0, 0, ink);
  await frame(cv, d, caption);
  return cv;
}

/** A cleared image, ordered-dithered onto ink, (fill), stock, cream. */
async function imageCover(entry: CoverEntry, stockHex: string, caption: string, paths: CoverPaths, d: number): Promise<Canvas> {
  const w = COVER_W * d;
  const h = COVER_H * d;
  const b = BORDER * d;
  const file = join(paths.imagesDir, entry.file);
  if (!existsSync(file)) throw new CoverError(`cover manifest entry "${entry.id}": image ${file} does not exist`);
  const { data, info } = await sharp(file)
    .resize(w - 2 * b, h - 2 * b, { fit: 'cover', kernel: 'lanczos3' })
    .greyscale()
    .raw()
    .toBuffer({ resolveWithObject: true });
  const steps: Rgb[] = [rgb(INK), ...(entry.fill ? [rgb(FILL_HEX[entry.fill])] : []), rgb(stockHex), rgb(CREAM)];
  const idx = orderedDither(new Uint8Array(data), info.width, info.height, steps.length);
  const cv = new Canvas(w, h, rgb(stockHex));
  for (let y = 0; y < info.height; y++) for (let x = 0; x < info.width; x++) cv.set(b + x, b + y, steps[idx[y * info.width + x]]);
  await frame(cv, d, caption);
  return cv;
}

/** Write the covers for every Article, or for `slug` alone. Returns the file names written. */
export async function runCovers({ slug, ...paths }: CoverPaths & { slug?: string }): Promise<string[]> {
  const manifest = existsSync(paths.manifestPath) ? parseManifest(readFileSync(paths.manifestPath, 'utf8'), paths.manifestPath) : [];
  const articles = readArticles(paths.contentDir);
  const chosen = slug === undefined ? articles : articles.filter((a) => a.slug === slug);
  if (slug !== undefined && !chosen.length) throw new CoverError(`--slug "${slug}": no Article ${join(paths.contentDir, 'writing', slug)}.mdx or .md`);

  // Decide every cover before drawing any: a refused entry stops the run with nothing written for it or its neighbours.
  const jobs = chosen.map((article) => {
    const seriesFile = join(paths.contentDir, 'series', `${article.series}.md`);
    if (!existsSync(seriesFile)) throw new CoverError(`${article.file}: field "series": no series file ${seriesFile}`);
    const series = read(seriesFile, seriesFront);
    const stockHex = STOCK_HEX[series.stock];
    let entry: CoverEntry | null = null;
    if (article.cover !== 'sticker') {
      entry = manifest.find((e) => e.id === article.cover) ?? null;
      if (!entry) throw new CoverError(`${article.file}: field "cover": "${article.cover}" is "sticker" or an id in the cover manifest, and the manifest has no entry "${article.cover}"`);
      const why = whyRefused(entry);
      if (why) throw new CoverError(`cover manifest entry "${entry.id}" (used by ${article.file}) is refused: ${why}`);
    }
    return { article, entry, stockHex, caption: series.title.toUpperCase() };
  });

  mkdirSync(paths.outDir, { recursive: true });
  const written: string[] = [];
  for (const { article, entry, stockHex, caption } of jobs) {
    for (const d of DENSITIES) {
      const cv = entry ? await imageCover(entry, stockHex, caption, paths, d) : await stickerCover(article, stockHex, caption, paths, d);
      const name = `${article.slug}@${d}x.webp`;
      await sharp(Buffer.from(cv.px), { raw: { width: cv.w, height: cv.h, channels: 3 } }).webp(WEBP).toFile(join(paths.outDir, name));
      written.push(name);
    }
  }
  return written;
}

/** `--slug a` or `--slug=a`; anything else is an error, so a typo cannot rewrite every cover. */
export function parseArgs(argv: string[]): { slug?: string } {
  let slug: string | undefined;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--slug') slug = argv[++i];
    else if (a.startsWith('--slug=')) slug = a.slice('--slug='.length);
    else throw new CoverError(`unknown argument "${a}": the only option is --slug <slug>`);
    if (!slug) throw new CoverError('--slug needs an Article slug');
  }
  return { slug };
}

// Run only as a script, not when a test imports it. realpath: argv[1] keeps junctions and drive-letter case.
if (process.argv[1] && realpathSync.native(resolve(process.argv[1])) === realpathSync.native(fileURLToPath(import.meta.url))) {
  try {
    const paths: CoverPaths = {
      contentDir: process.env.COVERS_CONTENT ?? join(root, 'content'),
      manifestPath: process.env.COVERS_MANIFEST ?? join(root, 'content', 'covers', 'manifest.json'),
      imagesDir: process.env.COVERS_SRC ?? join(root, 'assets', 'covers'),
      stickersDir: process.env.STICKERS_DIR ?? join(root, 'public', 'stickers'),
      outDir: process.env.COVERS_OUT ?? join(root, 'public', 'covers'),
    };
    const files = await runCovers({ ...paths, ...parseArgs(process.argv.slice(2)) });
    console.log(`art:covers wrote ${files.length} files to ${paths.outDir}`);
  } catch (e) {
    if (!(e instanceof CoverError) && !(e instanceof Error)) throw e;
    console.error(`art:covers: ${e.message}`);
    process.exitCode = 1;
  }
}
