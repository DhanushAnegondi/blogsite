import { existsSync, readdirSync, readFileSync, rmSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative, resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { Rejected, writeSuggestion, type Upload } from '../../src/suggestions/writer';

const NOW = new Date(2026, 11, 7, 14, 5, 9);
const MIB = 1024 * 1024;
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const bytes = (magic: number[], total: number) => {
  const b = new Uint8Array(total);
  b.set(magic);
  return b;
};
const png = (total = 108) => bytes(PNG, total);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

let root: string;
let saved: string | undefined;
const mdPath = () => join(root, 'suggestions.md');
const imagesDir = () => join(root, 'images');
const walk = (dir: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
const nothingWritten = () => {
  expect(existsSync(mdPath())).toBe(false);
  expect(existsSync(imagesDir()) ? readdirSync(imagesDir()) : []).toEqual([]);
};

beforeEach(() => {
  saved = process.env.SUGGESTIONS_DIR;
  root = mkdtempSync(join(tmpdir(), 'sugg-'));
  process.env.SUGGESTIONS_DIR = root;
});
afterEach(() => {
  if (saved === undefined) delete process.env.SUGGESTIONS_DIR;
  else process.env.SUGGESTIONS_DIR = saved;
  rmSync(root, { recursive: true, force: true });
});

describe('writer', () => {
  it('appends dated entries', async () => {
    await writeSuggestion({ text: 'first note', images: [] }, NOW);
    const first = readFileSync(mdPath());
    const res = await writeSuggestion({ text: 'second note', images: [] }, NOW);
    const all = readFileSync(mdPath());
    expect(all.subarray(0, first.length).equals(first)).toBe(true);
    expect(all.toString().match(/^## \d{4}-\d{2}-\d{2} \d{2}:\d{2}$/gm)).toHaveLength(2);
    expect(res).toEqual({ heading: '2026-12-07 14:05', words: 2, images: 0 });
  });

  it('saves image with server name', async () => {
    const cases: [number[], string][] = [
      [PNG, 'png'],
      [[0xff, 0xd8, 0xff, 0xe0], 'jpg'],
      [ascii('GIF89a'), 'gif'],
      [[...ascii('RIFF'), 1, 2, 3, 4, ...ascii('WEBP')], 'webp'],
    ];
    for (const [magic, ext] of cases) {
      rmSync(root, { recursive: true, force: true });
      const input = bytes(magic, 100 + magic.length);
      const res = await writeSuggestion({ text: 'shot', images: [{ bytes: input, name: 'shot.png' }] }, NOW);
      const files = readdirSync(imagesDir());
      expect(files).toHaveLength(1);
      expect(files[0]).toMatch(new RegExp('^[0-9]{8}-[0-9]{6}-[0-9a-f]{6}[.]' + ext + '$'));
      expect(readFileSync(join(imagesDir(), files[0])).equals(input)).toBe(true);
      expect(readFileSync(mdPath(), 'utf8')).toContain(`](images/${files[0]})`);
      expect(res.images).toBe(1);
    }
  });

  it('rejects bad type and oversize', async () => {
    const bad: Upload = { bytes: new Uint8Array(ascii('hello')), name: 'x.png' };
    await expect(writeSuggestion({ text: 'a', images: [bad] }, NOW)).rejects.toBeInstanceOf(Rejected);
    nothingWritten();
    await expect(
      writeSuggestion({ text: 'a', images: [{ bytes: png(5 * MIB + 1) }] }, NOW),
    ).rejects.toBeInstanceOf(Rejected);
    nothingWritten();
    await expect(
      writeSuggestion({ text: 'a', images: [{ bytes: png() }, bad] }, NOW),
    ).rejects.toBeInstanceOf(Rejected);
    nothingWritten();
    const ok = await writeSuggestion({ text: 'a', images: [{ bytes: png(5 * MIB) }] }, NOW);
    expect(ok.images).toBe(1);
  });

  it('ignores client path', async () => {
    for (const name of ['../../x.png', 'C:' + String.fromCharCode(92) + 'x.png', '/etc/x.png']) {
      await writeSuggestion({ text: 'a', images: [{ bytes: png(), name }] }, NOW);
    }
    const files = walk(root).filter((f) => !f.endsWith('suggestions.md'));
    expect(files).toHaveLength(3);
    for (const f of files) expect(relative(imagesDir(), f).startsWith('..')).toBe(false);
    expect(existsSync(resolve(root, '..', 'x.png'))).toBe(false);
    expect(existsSync(resolve(root, '..', '..', 'x.png'))).toBe(false);
  });

  it('queue serialises appends', async () => {
    const lines = (i: number) => `note ${i}\nline two ${i}\nline three ${i}`;
    const jobs = Array.from({ length: 10 }, (_, i) =>
      writeSuggestion(
        { text: lines(i), images: i === 0 ? [{ bytes: png(MIB) }] : [] },
        NOW,
      ),
    );
    await Promise.all(jobs);
    const entries = readFileSync(mdPath(), 'utf8').split(/^## 2026-12-07 14:05\n/m).slice(1);
    expect(entries).toHaveLength(10);
    entries.forEach((e, i) => {
      expect(e).toContain(lines(i));
      expect(e).toContain(`note ${i}\n`);
      expect(e.match(/note \d/g)).toHaveLength(1);
    });
    expect(entries[0]).toMatch(/\]\(images\/[^)]+\.png\)/);
  });
});
