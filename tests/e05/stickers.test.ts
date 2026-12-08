import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync } from 'node:fs';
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

// A synthetic raw sticker, so the resize, re-threshold and WebP code runs in CI (it has no assets/).
const N = 200;
/** A cream disc, optionally with a 1px dark rim of full alpha (the fringe the erode must eat), a half-alpha haze ring
 *  and a speck outside. `alpha` is the disc's own alpha. */
const discPixels = (alpha: number, rim: boolean) => {
  const px = Buffer.alloc(N * N * 4);
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      const d = Math.hypot(x - 99.5, y - 99.5);
      const o = (y * N + x) * 4;
      let rgba = [0, 0, 0, 0];
      if (d <= 78) rgba = [243, 230, 196, alpha];
      else if (rim && d <= 79) rgba = [20, 20, 60, 255];
      else if (rim && d <= 82) rgba = [243, 230, 196, 60];
      else if (rim && x === 5 && y === 5) rgba = [0, 0, 0, 90];
      px.set(rgba, o);
    }
  }
  return px;
};
const writeDisc = (file: string, alpha = 255, rim = true) =>
  sharp(discPixels(alpha, rim), { raw: { width: N, height: N, channels: 4 } }).png().toFile(file);
const names = (id: string) => CSS.flatMap((css) => DENSITIES.map((d) => `${id}-${css}@${d}x.webp`)).sort();
const opaqueOf = async (file: string) => {
  const { data } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const alphas = new Set<number>();
  let opaque = 0;
  let darkest = 255;
  for (let i = 0; i < data.length; i += 4) {
    alphas.add(data[i + 3]);
    if (data[i + 3] === 255) {
      opaque++;
      darkest = Math.min(darkest, data[i]);
    }
  }
  return { opaque, darkest, alphas };
};

describe('runStickers on a synthetic sticker (runs in CI)', () => {
  const tmp = mkdtempSync(join(tmpdir(), 'synth-'));
  afterAll(() => tidy(tmp));
  const sha = (p: string) => createHash('sha256').update(readFileSync(p)).digest('hex');

  /** A source folder holding one disc under `file`. Every test builds its own, so each runs alone and in any order. */
  const discDir = async (name: string, file = 'disc.png', alpha = 255, rim = true) => {
    mkdirSync(join(tmp, name), { recursive: true });
    await writeDisc(join(tmp, name, file), alpha, rim);
    return join(tmp, name);
  };
  const filesIn = (dir: string) => (existsSync(dir) ? readdirSync(dir).sort() : []);

  it('writes every size and density as a WebP with alpha, hard-edged, rim eroded', async () => {
    const src = await discDir('a');
    const files = await runStickers({ srcDir: src, outDir: join(tmp, 'a-out') });
    expect([...files].sort()).toEqual(names('disc'));
    expect(readdirSync(join(tmp, 'a-out')).sort()).toEqual(names('disc'));
    for (const css of CSS) {
      for (const d of DENSITIES) {
        const f = `disc-${css}@${d}x.webp`;
        const meta = await sharp(join(tmp, 'a-out', f)).metadata();
        expect([meta.format, meta.width, meta.height, meta.hasAlpha], f).toEqual(['webp', css * d, css * d, true]);
        const { opaque, darkest, alphas } = await opaqueOf(join(tmp, 'a-out', f));
        expect([...alphas].sort((x, y) => x - y), `${f} alpha values`).toEqual([0, 255]);
        expect(opaque, `${f} keeps the disc`).toBeGreaterThan(0);
        expect(darkest, `${f}: the dark 1px rim is eroded away`).toBeGreaterThan(200);
      }
    }
  }, 60_000);

  it('the threshold: alpha 128 survives, alpha 127 is gone, at every size', async () => {
    for (const [dir, alpha] of [['keep', 128], ['drop', 127]] as const) {
      const src = await discDir(dir, 'disc.png', alpha, false);
      const files = await runStickers({ srcDir: src, outDir: join(tmp, `${dir}-out`) });
      for (const f of files) {
        const { opaque } = await opaqueOf(join(tmp, `${dir}-out`, f));
        if (alpha >= ALPHA_THRESHOLD) expect(opaque, `${dir}/${f}`).toBeGreaterThan(0);
        else expect(opaque, `${dir}/${f}`).toBe(0);
      }
    }
  }, 60_000);

  it('takes .PNG sources and is deterministic', async () => {
    const lower = await discDir('low', 'disc.png');
    const upper = await discDir('up', 'DISC.PNG');
    await runStickers({ srcDir: lower, outDir: join(tmp, 'low-out') });
    await runStickers({ srcDir: upper, outDir: join(tmp, 'up-out') });
    expect(readdirSync(join(tmp, 'up-out')).sort()).toEqual(names('DISC'));
    expect(sha(join(tmp, 'up-out', 'DISC-96@2x.webp'))).toBe(sha(join(tmp, 'low-out', 'disc-96@2x.webp')));
  }, 60_000);

  it('rejects inputs that are not square RGBA, naming the file, and writes nothing', async () => {
    mkdirSync(join(tmp, 'rgb'), { recursive: true });
    await sharp({ create: { width: 64, height: 64, channels: 3, background: '#f3e6c4' } }).png().toFile(join(tmp, 'rgb', 'flat.png'));
    await expect(runStickers({ srcDir: join(tmp, 'rgb'), outDir: join(tmp, 'rgb-out') })).rejects.toThrow(/flat\.png.*RGBA.*3 channels/);
    mkdirSync(join(tmp, 'wide'), { recursive: true });
    await sharp({ create: { width: 80, height: 40, channels: 4, background: { r: 1, g: 2, b: 3, alpha: 1 } } }).png().toFile(join(tmp, 'wide', 'wide.png'));
    await expect(runStickers({ srcDir: join(tmp, 'wide'), outDir: join(tmp, 'wide-out') })).rejects.toThrow(/wide\.png.*80x40/);
    expect(filesIn(join(tmp, 'rgb-out'))).toEqual([]);
    expect(filesIn(join(tmp, 'wide-out'))).toEqual([]);
    mkdirSync(join(tmp, 'empty'), { recursive: true });
    await expect(runStickers({ srcDir: join(tmp, 'empty'), outDir: join(tmp, 'empty-out') })).rejects.toThrow(/no sticker PNGs/);
  });

  /** A good RGBA disc `a.png` and a flat RGB `b.png`: the good one sorts first, so it would be written before `b` is read. */
  const mixedDir = async (name: string) => {
    const src = await discDir(name, 'a.png');
    await sharp({ create: { width: 64, height: 64, channels: 3, background: '#f3e6c4' } }).png().toFile(join(src, 'b.png'));
    return src;
  };

  it('a folder with one good and one bad PNG writes no file at all (#166)', async () => {
    const src = await mixedDir('mixed');
    await expect(runStickers({ srcDir: src, outDir: join(tmp, 'mixed-out') })).rejects.toThrow(/b\.png.*RGBA.*3 channels/);
    expect(filesIn(join(tmp, 'mixed-out'))).toEqual([]);
  }, 60_000);

  describe('the art:stickers script', () => {
    const run = (script: string, srcDir: string, outDir: string) =>
      execFileSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', script], {
        env: { ...process.env, STICKERS_SRC: srcDir, STICKERS_OUT: outDir },
        encoding: 'utf8',
        stdio: 'pipe',
      });
    const pipeline = join(root, 'src', 'art', 'pipeline');

    it('writes its files when started through a junction', async () => {
      const src = await discDir('cli-src-link');
      const link = join(tmp, 'link');
      symlinkSync(pipeline, link, 'junction');
      const out = run(join(link, 'stickers.ts'), src, join(tmp, 'cli-out'));
      expect(out).toContain(`wrote ${CSS.length * DENSITIES.length} files`);
      expect(readdirSync(join(tmp, 'cli-out')).sort()).toEqual(names('disc'));
    }, 60_000);

    it.skipIf(process.platform !== 'win32')('writes its files when the drive letter is lower case', async () => {
      const src = await discDir('cli-src-drive');
      const script = join(pipeline, 'stickers.ts').replace(/^[A-Z]:/, (d) => d.toLowerCase());
      run(script, src, join(tmp, 'cli-out2'));
      expect(readdirSync(join(tmp, 'cli-out2')).sort()).toEqual(names('disc'));
    }, 60_000);

    it('exits non-zero with a message when there is nothing to do', () => {
      mkdirSync(join(tmp, 'none'), { recursive: true });
      expect(() => run(join(pipeline, 'stickers.ts'), join(tmp, 'none'), join(tmp, 'none-out'))).toThrow(/no sticker PNGs/);
    }, 60_000);

    it('exits non-zero on a bad PNG and leaves the output folder empty (#166)', async () => {
      const src = await mixedDir('cli-mixed');
      expect(() => run(join(pipeline, 'stickers.ts'), src, join(tmp, 'cli-mixed-out'))).toThrow(/b\.png/);
      expect(filesIn(join(tmp, 'cli-mixed-out'))).toEqual([]);
    }, 60_000);
  });
});
