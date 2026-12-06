import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, utimesSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { afterAll, describe, expect, it } from 'vitest';
import { runCovers } from '../../src/art/pipeline/covers.ts';
import { halftoneShadow, pickFill } from '../../src/art/pipeline/dither.ts';

const root = fileURLToPath(new URL('../..', import.meta.url));
const fx = join(root, 'tests', 'fixtures', 'covers');

// Hand-derived from design.md: ink, cream, the four series stocks and the nine taste.md fills.
const INK = '2b2b2b';
const CREAM = 'f3e6c4';
const STOCK = { orange: 'ff7a1a', cyan: '6fe6ea' } as const;
const FILLS = ['c3a6e8', 'ff7a1a', 'ff6f9a', 'b4d353', '6fe6ea', 'f1e7a8', '7a5ea0', 'ef4b4b', 'f0c232'];

const temps: string[] = [];
afterAll(() => {
  for (const dir of temps) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* left for the OS temp cleaner */
    }
  }
});

/** A temp project: content/writing holds the named fixture articles, content/series both fixture series. */
function stage(names: string[]) {
  const base = mkdtempSync(join(tmpdir(), 'covers-'));
  temps.push(base);
  const contentDir = join(base, 'content');
  mkdirSync(join(contentDir, 'writing'), { recursive: true });
  for (const n of names) copyFileSync(join(fx, 'articles', `${n}.mdx`), join(contentDir, 'writing', `${n}.mdx`));
  cpSync(join(fx, 'series'), join(contentDir, 'series'), { recursive: true });
  const paths = {
    contentDir,
    manifestPath: join(fx, 'manifest.json'),
    imagesDir: join(fx, 'src'),
    stickersDir: join(root, 'public', 'stickers'),
    outDir: join(base, 'out'),
  };
  return paths;
}

const colours = async (file: string) => {
  const { data } = await sharp(file).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const seen = new Set<string>();
  for (let i = 0; i < data.length; i += 3) seen.add(Buffer.from(data.subarray(i, i + 3)).toString('hex'));
  return seen;
};

const pixel = (data: Buffer, w: number, x: number, y: number) => Buffer.from(data.subarray((y * w + x) * 3, (y * w + x) * 3 + 3)).toString('hex');

describe('covers', () => {
  it('sticker fallback cover', async () => {
    const p = stage(['a']);
    const written = await runCovers(p);
    expect(written.sort()).toEqual(['a@1x.webp', 'a@2x.webp']);
    for (const [file, w, h] of [['a@1x.webp', 280, 350], ['a@2x.webp', 560, 700]] as const) {
      const meta = await sharp(join(p.outDir, file)).metadata();
      expect([meta.format, meta.width, meta.height], file).toEqual(['webp', w, h]);
      expect(w * 5, '4:5').toBe(h * 4);
    }
  }, 60_000);

  it('the sticker bleeds off the left and bottom edges, the stock fills the rest', async () => {
    const p = stage(['a']);
    await runCovers(p);
    const { data, info } = await sharp(join(p.outDir, 'a@2x.webp')).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const b = 12; // 6 css px of cream die-cut border at 2x
    const inner = (x: number, y: number) => pixel(data, info.width, x, y);
    // the border is cream on all four sides
    for (const [x, y] of [[0, 0], [info.width - 1, 0], [0, info.height - 1], [info.width - 1, info.height - 1], [b - 1, 300], [300, info.height - 1]]) {
      expect(inner(x, y), `border at ${x},${y}`).toBe(CREAM);
    }
    // object pixels (ink or the fill, not the stock) touch the inner left column and the inner bottom row
    const off = (hex: string) => hex !== STOCK.orange;
    const leftTouch = Array.from({ length: info.height - 2 * b }, (_, i) => inner(b, b + i)).filter(off).length;
    const bottomTouch = Array.from({ length: info.width - 2 * b }, (_, i) => inner(b + i, info.height - b - 1)).filter(off).length;
    expect(leftTouch).toBeGreaterThan(40);
    expect(bottomTouch).toBeGreaterThan(40);
    // the right inner column below the caption plate is mostly bare stock: one object, not a scene
    const rightStock = Array.from({ length: 300 }, (_, i) => inner(info.width - b - 1, info.height - b - 300 + i)).filter((h) => h === STOCK.orange).length;
    expect(rightStock).toBeGreaterThan(200);
  }, 60_000);

  it('palette is limited', async () => {
    for (const [name, stock] of [['a', STOCK.orange], ['c', STOCK.cyan]] as const) {
      const p = stage([name]);
      await runCovers(p);
      for (const d of ['1x', '2x']) {
        const seen = await colours(join(p.outDir, `${name}@${d}.webp`));
        const extra = [...seen].filter((c) => c !== INK && c !== CREAM && c !== stock);
        expect(extra.length, `${name}@${d} has ${[...seen].join(',')}`).toBeLessThanOrEqual(1);
        for (const c of extra) expect(FILLS, `${name}@${d} fill ${c}`).toContain(c);
        expect(seen.has(stock), 'the stock shows').toBe(true);
        expect(seen.has(INK) && seen.has(CREAM), 'ink and cream show').toBe(true);
      }
    }
  }, 60_000);

  it('palette is limited for a cleared image source', async () => {
    const p = stage(['card-ok']);
    await runCovers(p);
    const seen = await colours(join(p.outDir, 'card-ok@2x.webp'));
    // manifest fill is red #ef4b4b, series stock orange
    expect([...seen].filter((c) => ![INK, CREAM, STOCK.orange, 'ef4b4b'].includes(c))).toEqual([]);
    expect(seen.size).toBeGreaterThanOrEqual(3);
  }, 60_000);

  it('refuses uncleared source', async () => {
    const p = stage(['card-uncleared']);
    await expect(runCovers(p)).rejects.toThrow(/card-uncleared/);
    expect(existsSync(p.outDir) ? readdirSync(p.outDir) : []).toEqual([]);
    // the script itself exits non-zero and names the entry on stderr
    let status = 0;
    let stderr = '';
    try {
      execFileSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', join(root, 'src', 'art', 'pipeline', 'covers.ts')], {
        env: { ...process.env, COVERS_CONTENT: p.contentDir, COVERS_MANIFEST: p.manifestPath, COVERS_SRC: p.imagesDir, COVERS_OUT: p.outDir },
        stdio: 'pipe',
      });
    } catch (e) {
      const err = e as { status: number; stderr: Buffer };
      status = err.status;
      stderr = String(err.stderr);
    }
    expect(status).not.toBe(0);
    expect(stderr).toContain('card-uncleared');
  }, 60_000);

  it('refuses unchecked Flickr licence', async () => {
    await expect(runCovers(stage(['flickr-unchecked']))).rejects.toThrow(/flickr-unchecked/);
    // a cleared, licence-checked Flickr entry passes, and a cover id with no manifest entry names itself
    const ok = stage(['flickr-ok']);
    expect(await runCovers(ok)).toEqual(['flickr-ok@1x.webp', 'flickr-ok@2x.webp']);
    await expect(runCovers(stage(['missing-entry']))).rejects.toThrow(/no-such-entry/);
  }, 60_000);

  it('slug flag writes one Article', async () => {
    const p = stage(['a', 'b']);
    await runCovers(p);
    const old = new Date('2001-01-01T00:00:00Z');
    for (const f of ['a@1x.webp', 'a@2x.webp', 'b@1x.webp', 'b@2x.webp']) utimesSync(join(p.outDir, f), old, old);
    const bBefore = createHash('sha1').update(readFileSync(join(p.outDir, 'b@2x.webp'))).digest('hex');
    const written = await runCovers({ ...p, slug: 'a' });
    expect(written.sort()).toEqual(['a@1x.webp', 'a@2x.webp']);
    for (const f of ['a@1x.webp', 'a@2x.webp']) expect(statSync(join(p.outDir, f)).mtimeMs).toBeGreaterThan(old.getTime() + 1000);
    for (const f of ['b@1x.webp', 'b@2x.webp']) expect(statSync(join(p.outDir, f)).mtimeMs).toBe(old.getTime());
    expect(createHash('sha1').update(readFileSync(join(p.outDir, 'b@2x.webp'))).digest('hex')).toBe(bBefore);
    // an unknown slug is an error, not an empty run
    await expect(runCovers({ ...p, slug: 'nope' })).rejects.toThrow(/nope/);
  }, 60_000);

  it('same inputs give the same bytes', async () => {
    const p = stage(['a']);
    await runCovers(p);
    const first = readFileSync(join(p.outDir, 'a@2x.webp'));
    await runCovers(p);
    expect(readFileSync(join(p.outDir, 'a@2x.webp')).equals(first)).toBe(true);
  }, 60_000);

  it('halftone only on the shadow side', () => {
    // 20x20 plane, an object block at x 6..11, y 6..11. Light comes from the upper left, so the shadow runs right and down.
    const w = 20;
    const alpha = new Uint8Array(w * w);
    for (let y = 6; y <= 11; y++) for (let x = 6; x <= 11; x++) alpha[y * w + x] = 255;
    const dots = halftoneShadow(alpha, w, w, { reach: 8, pitch: 3 });
    const hit: [number, number][] = [];
    dots.forEach((v, i) => v && hit.push([i % w, Math.floor(i / w)]));
    expect(hit.length).toBeGreaterThan(5);
    for (const [x, y] of hit) {
      expect(alpha[y * w + x], `dot ${x},${y} sits on the object`).toBe(0);
      expect(x >= 7 && y >= 7, `dot ${x},${y} is on the lit side`).toBe(true);
    }
  });

  it('picks one fill, never the stock, and none that speckles with cream', () => {
    const px = (colors: [number, number, number][]) => Uint8Array.from(colors.flatMap(([r, g, b]) => [r, g, b, 255]));
    const red: [number, number, number][] = [[239, 75, 75], [239, 75, 75], [239, 75, 75]];
    const pink: [number, number, number][] = [[255, 111, 154], [255, 111, 154]];
    expect(pickFill(px([...red, ...pink]), '#ff7a1a')).toBe('#ef4b4b');
    expect(pickFill(px([...red, ...pink]), '#ef4b4b')).toBe('#ff6f9a'); // red is the stock here
    expect(pickFill(px([[43, 43, 43], [243, 230, 196]]), '#ff7a1a')).toBeNull(); // ink and cream are not fills
    expect(pickFill(px([[241, 231, 168], [241, 231, 168]]), '#ff7a1a')).toBeNull(); // butter is 28 from cream
  });

  it('series stock hexes match the design tokens', () => {
    const css = readFileSync(join(root, 'app', 'globals.css'), 'utf8');
    for (const [name, hex] of [['orange', 'ff7a1a'], ['lime', 'b4d353'], ['cyan', '6fe6ea'], ['mustard', 'f0c232']]) {
      expect(css).toContain(`--color-object-${name}: #${hex}`);
    }
  });
});
