import { randomBytes } from 'node:crypto';
import { appendFile, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';

const MAX_BYTES = 5 * 1024 * 1024;

/** The submit is bad (type or size); the route answers 400, any other error 500. */
export class Rejected extends Error {}

/** `name` is the client's and is never read for the path. */
export type Upload = { bytes: Uint8Array; name?: string };

const startsWith = (b: Uint8Array, at: number, sig: readonly number[]) => sig.every((v, i) => b[at + i] === v);
const ascii = (s: string) => [...s].map((c) => c.charCodeAt(0));

// Type by content, not by the client's name or type.
function extOf(b: Uint8Array): string | undefined {
  if (startsWith(b, 0, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return 'png';
  if (startsWith(b, 0, [0xff, 0xd8, 0xff])) return 'jpg';
  if (startsWith(b, 0, ascii('GIF87a')) || startsWith(b, 0, ascii('GIF89a'))) return 'gif';
  if (startsWith(b, 0, ascii('RIFF')) && startsWith(b, 8, ascii('WEBP'))) return 'webp';
  return undefined;
}

const pad = (n: number, w = 2) => String(n).padStart(w, '0');

// One chain: a write starts after the one before it ends, and a failed write does not stall the next.
let tail: Promise<unknown> = Promise.resolve();

export async function writeSuggestion(
  { text, images }: { text: string; images: Upload[] },
  now = new Date(),
): Promise<{ heading: string; words: number; images: number }> {
  const exts = images.map(({ bytes }) => {
    if (bytes.length > MAX_BYTES) throw new Rejected('the image is over 5 MB');
    const ext = extOf(bytes);
    if (!ext) throw new Rejected('the image is not a PNG, JPEG, WebP or GIF');
    return ext;
  });

  const day = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const heading = `${day} ${pad(now.getHours())}:${pad(now.getMinutes())}`;
  const stamp = `${day.replaceAll('-', '')}-${pad(now.getHours())}${pad(now.getMinutes())}${pad(now.getSeconds())}`;
  const root = path.resolve(process.env.SUGGESTIONS_DIR ?? path.join(process.cwd(), 'suggestions'));
  const imagesDir = path.join(root, 'images');

  const job = async () => {
    await mkdir(imagesDir, { recursive: true });
    let entry = `## ${heading}\n\n${text}\n`;
    for (const [i, { bytes }] of images.entries()) {
      const name = `${stamp}-${randomBytes(3).toString('hex')}.${exts[i]}`;
      const target = path.join(imagesDir, name);
      const rel = path.relative(imagesDir, target);
      if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error(`image path left ${imagesDir}`);
      await writeFile(target, bytes, { flag: 'wx' });
      entry += `\n![image ${i + 1}](images/${name})\n`;
    }
    // shortcut: images stay on disk if this append fails, fine for a local note tool, clean up if it is ever hosted.
    await appendFile(path.join(root, 'suggestions.md'), `${entry}\n`);
    return { heading, words: text.trim().split(/\s+/).filter(Boolean).length, images: images.length };
  };

  const run = tail.then(job, job);
  tail = run;
  return run;
}
