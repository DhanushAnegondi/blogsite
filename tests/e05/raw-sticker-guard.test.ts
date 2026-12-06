import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));

// AD-9: only src/art/pipeline/* reads assets/. Nothing a page, the content or the build output
// ships may point at the raw folder.
// 'assets/stickers' in a string, or the Node way: join(dir, 'assets', 'stickers', ...).
const RAW_REF = /assets[\\/]+stickers|['"`]assets['"`]\s*,\s*['"`]stickers/;
// A comment cannot reach a page: src/content/schema/article.ts documents the id contract in one. Only whole-line
// comments in TypeScript source count; content (a Markdown bullet starts with '*') and build output never do.
const isComment = (line: string) => /^\s*(\/\/|\/\*|\*)/.test(line);
const refersToRaw = (text: string, commentsOk: boolean) =>
  text.split('\n').some((l) => RAW_REF.test(l) && !(commentsOk && isComment(l)));
const IDS = ['bloom', 'click-go', 'gogo', 'hello', 'move-it', 'nice', 'sweet', 'wow', 'yay', 'zoom'];
const CLEANED = /^(bloom|click-go|gogo|hello|move-it|nice|sweet|wow|yay|zoom)-(56|64|72|96|120|160|280)@[12]x\.webp$/;

const walk = (dir: string): string[] =>
  !existsSync(dir)
    ? []
    : readdirSync(dir, { withFileTypes: true }).flatMap((d) => (d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]));

/** Text files under `dir` that name the raw sticker folder, skipping the pipeline's own folder. */
function rawReferences(dir: string, skip: string[] = []): string[] {
  return walk(dir)
    .filter((f) => !skip.some((s) => f.startsWith(s)))
    .filter((f) => statSync(f).size < 4_000_000 && !/\.(webp|png|jpe?g|gif|woff2?|ico)$/i.test(f))
    .filter((f) => refersToRaw(readFileSync(f, 'utf8'), /\.tsx?$/.test(f)))
    .map((f) => relative(root, f).replaceAll('\\', '/'));
}

/** Files under public/ that are not the cleaned set. */
function publicIssues(publicDir: string): string[] {
  return walk(publicDir)
    .map((f) => relative(publicDir, f).replaceAll('\\', '/'))
    .filter((rel) => {
      const name = rel.split('/').pop()!;
      const stem = name.replace(/\.[^.]+$/, '');
      if (rel.startsWith('stickers/')) return !CLEANED.test(name) || rel.split('/').length !== 2;
      // raw stickers are PNGs named after their id: zoom.png, zoom-raw.png, zoom@full.png
      return IDS.some((id) => stem === id || stem.startsWith(`${id}-`) || stem.startsWith(`${id}@`)) && /\.png$/i.test(name);
    });
}

describe('stickers', () => {
  it('no raw sticker reference', () => {
    const pipeline = join(root, 'src', 'art', 'pipeline');
    expect(rawReferences(join(root, 'app'))).toEqual([]);
    expect(rawReferences(join(root, 'src'), [pipeline])).toEqual([]);
    expect(rawReferences(join(root, 'content'))).toEqual([]);
    expect(rawReferences(join(root, 'public'))).toEqual([]);
    expect(rawReferences(join(root, '.next'))).toEqual([]);
  });

  it('public/ holds only the cleaned sticker set', () => {
    expect(readdirSync(join(root, 'public', 'stickers')).length).toBeGreaterThan(0);
    expect(publicIssues(join(root, 'public'))).toEqual([]);
  });

  describe('the guard itself', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'guard-'));
    afterAll(() => rmSync(tmp, { recursive: true, force: true }));

    it('finds a raw reference, in a source file and a build file', () => {
      mkdirSync(join(tmp, 'src'), { recursive: true });
      writeFileSync(join(tmp, 'src', 'a.tsx'), 'const s = "/assets/stickers/hello.png";');
      writeFileSync(join(tmp, 'src', 'b.js'), 'x("assets\\\\stickers\\\\wow.png")');
      writeFileSync(join(tmp, 'src', 'ok.tsx'), 'const s = "/stickers/hello-96@2x.webp";');
      writeFileSync(join(tmp, 'src', 'c.ts'), "const f = join(process.cwd(), 'assets', 'stickers', id + '.png');");
      writeFileSync(join(tmp, 'src', 'note.ts'), '// the raw ones live in assets/stickers/<id>.png');
      writeFileSync(join(tmp, 'src', 'post.md'), '* ![](/assets/stickers/hello.png)');
      writeFileSync(join(tmp, 'src', 'min.js'), '/*! banner */ x("/assets/stickers/wow.png")');
      expect(rawReferences(tmp).map((f) => f.split('/').pop()).sort()).toEqual(['a.tsx', 'b.js', 'c.ts', 'min.js', 'post.md']);
    });

    it('flags a raw png or a misnamed file in public/', () => {
      mkdirSync(join(tmp, 'pub', 'stickers'), { recursive: true });
      writeFileSync(join(tmp, 'pub', 'stickers', 'hello-96@2x.webp'), '');
      writeFileSync(join(tmp, 'pub', 'stickers', 'hello.png'), '');
      writeFileSync(join(tmp, 'pub', 'zoom.png'), '');
      writeFileSync(join(tmp, 'pub', 'img-wow-raw.png'), '');
      writeFileSync(join(tmp, 'pub', 'wow-raw.png'), '');
      writeFileSync(join(tmp, 'pub', 'wow-the-reader.webp'), '');
      writeFileSync(join(tmp, 'pub', 'favicon.ico'), '');
      expect(publicIssues(join(tmp, 'pub')).sort()).toEqual(['stickers/hello.png', 'wow-raw.png', 'zoom.png']);
    });
  });
});
