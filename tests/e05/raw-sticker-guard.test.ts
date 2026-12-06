import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));

// AD-9: only src/art/pipeline/* reads assets/. Nothing a page, the content or the build output ships may point
// at the raw folder, and no line is exempt: a comment is rewritten, never skipped (a Markdown bullet and a minified
// chunk both start with the characters a comment does).
// Matches 'assets/stickers' (any slash run, any case), 'assets','stickers' across quotes, commas, plus signs and
// line breaks (join(), path pieces), and template paths. Prose such as "assets, stickers" has no quote or slash.
const RAW_REF = /assets(?:[\\/]+|['"`][\s,+\\/'"`]*)stickers/i;
const IDS = ['bloom', 'click-go', 'gogo', 'hello', 'move-it', 'nice', 'sweet', 'wow', 'yay', 'zoom'];
const CLEANED = /^(bloom|click-go|gogo|hello|move-it|nice|sweet|wow|yay|zoom)-(56|64|72|96|120|160|280)@[12]x\.webp$/;
// Anything bigger is not read; it is reported, so it can never pass unseen.
const MAX_SCAN_BYTES = 64 * 1024 * 1024;

// A symbolic link is neither walked nor read: `next build` links each server external package (shiki, since #49)
// into .next/node_modules/<name>-<hash> -> node_modules/<name>, which is third-party code, not our build output.
const walk = (dir: string): string[] =>
  !existsSync(dir)
    ? []
    : readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
        d.isSymbolicLink() ? [] : d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)],
      );

/** Text files under `dir` that name the raw sticker folder, plus files too big to scan; skips the pipeline's own folder. */
function rawReferences(dir: string, { skip = [], maxBytes = MAX_SCAN_BYTES }: { skip?: string[]; maxBytes?: number } = {}): string[] {
  return walk(dir)
    .filter((f) => !skip.some((s) => f.startsWith(s)))
    .filter((f) => !/\.(webp|png|jpe?g|gif|woff2?|ico)$/i.test(f))
    .flatMap((f) => {
      const rel = relative(root, f).replaceAll('\\', '/');
      if (statSync(f).size > maxBytes) return [`${rel} (over ${maxBytes} bytes, not scanned)`];
      return RAW_REF.test(readFileSync(f, 'utf8')) ? [rel] : [];
    });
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

const nextDir = join(root, '.next');

/** Problems with the build output. `required` (the CI step after Build) turns a missing build into a failure. */
function buildProblems(dir: string, required: boolean): string[] {
  if (required && !existsSync(join(dir, 'BUILD_ID'))) return [`${dir}: no BUILD_ID, so there is no finished build to scan (run npm run build first)`];
  return rawReferences(dir, { skip: [join(dir, 'cache')] });
}

describe('stickers', () => {
  it('no raw sticker reference', () => {
    const pipeline = join(root, 'src', 'art', 'pipeline');
    expect(rawReferences(join(root, 'app'))).toEqual([]);
    expect(rawReferences(join(root, 'src'), { skip: [pipeline] })).toEqual([]);
    expect(rawReferences(join(root, 'content'))).toEqual([]);
    expect(rawReferences(join(root, 'public'))).toEqual([]);
  });

  // `npm test` runs before Build on CI, so .next is only scanned when it exists. `npm run test:guard` runs after
  // Build with GUARD_REQUIRE_BUILD=1, where a missing build fails instead of passing with nothing to scan.
  // .next/cache is the build cache, never shipped; every other file under .next is scanned.
  const requireBuild = process.env.GUARD_REQUIRE_BUILD === '1';
  it.skipIf(!requireBuild && !existsSync(nextDir))('no raw sticker reference in the build output', () => {
    expect(buildProblems(nextDir, requireBuild)).toEqual([]);
  });

  it('public/ holds only the cleaned sticker set', () => {
    expect(readdirSync(join(root, 'public', 'stickers')).length).toBeGreaterThan(0);
    expect(publicIssues(join(root, 'public'))).toEqual([]);
  });

  describe('the guard itself', () => {
    const tmp = mkdtempSync(join(tmpdir(), 'guard-'));
    afterAll(() => rmSync(tmp, { recursive: true, force: true }));

    it('finds a raw reference in every form, in any folder, comments included', () => {
      const src = join(tmp, 'src');
      mkdirSync(src, { recursive: true });
      const files: Record<string, string> = {
        'a.tsx': 'const s = "/assets/stickers/hello.png";',
        'b.js': 'x("assets\\\\stickers\\\\wow.png")',
        'c.ts': "const f = join(process.cwd(), 'assets', 'stickers', id + '.png');",
        'd.ts': 'const f = `${root}/assets/stickers/${id}.png`;',
        'e.ts': "const f = join(\n  root,\n  'assets',\n  'stickers',\n);",
        'f.js': 'x("assets"+"/"+"stickers")',
        'g.md': '* ![](/assets/stickers/hello.png)',
        'h.md': 'See ASSETS/Stickers/zoom.png',
        'min.js': '/*! banner */ x("/assets/stickers/wow.png")',
        'note.ts': '// the raw ones live in assets/stickers/<id>.png',
        'doc.tsx': '/**\n * raw art: assets/stickers\n */\nexport {};',
      };
      for (const [name, text] of Object.entries(files)) writeFileSync(join(src, name), text);
      writeFileSync(join(src, 'ok.tsx'), 'const s = "/stickers/hello-96@2x.webp";');
      writeFileSync(join(src, 'prose.md'), 'Design assets, stickers and icons; the assets and the stickers.');
      expect(rawReferences(tmp).map((f) => f.split('/').pop()).sort()).toEqual(Object.keys(files).sort());
    });

    it('reports a file too big to scan instead of skipping it', () => {
      mkdirSync(join(tmp, 'big'), { recursive: true });
      writeFileSync(join(tmp, 'big', 'huge.txt'), 'x'.repeat(500));
      writeFileSync(join(tmp, 'big', 'small.txt'), 'x'.repeat(50));
      const found = rawReferences(join(tmp, 'big'), { maxBytes: 100 });
      expect(found).toHaveLength(1);
      expect(found[0]).toContain('huge.txt');
      expect(found[0]).toContain('not scanned');
    });

    it('build output: a missing build fails when required, a planted chunk reference fails, a clean build passes', () => {
      const dir = join(tmp, 'dotnext');
      expect(buildProblems(dir, true)).toHaveLength(1);
      expect(buildProblems(dir, false)).toEqual([]);
      mkdirSync(join(dir, 'static', 'chunks'), { recursive: true });
      mkdirSync(join(dir, 'cache'), { recursive: true });
      writeFileSync(join(dir, 'BUILD_ID'), 'abc');
      writeFileSync(join(dir, 'static', 'chunks', 'app.js'), 'x("/stickers/zoom-96@2x.webp")');
      writeFileSync(join(dir, 'cache', 'big.pack'), 'assets/stickers');
      expect(buildProblems(dir, true)).toEqual([]);
      writeFileSync(join(dir, 'static', 'chunks', 'probe.js'), 'x("/assets/stickers/zoom.png")');
      expect(buildProblems(dir, true).map((f) => f.split('/').pop())).toEqual(['probe.js']);
    });

    it('build output: a linked external package directory is skipped, not read as a file (#49)', () => {
      const dir = join(tmp, 'dotnext-linked');
      const pkg = join(tmp, 'external-pkg');
      mkdirSync(join(dir, 'node_modules'), { recursive: true });
      mkdirSync(pkg, { recursive: true });
      writeFileSync(join(dir, 'BUILD_ID'), 'abc');
      writeFileSync(join(pkg, 'index.js'), 'export {}');
      symlinkSync(pkg, join(dir, 'node_modules', 'shiki-0123abcd'), 'junction'); // junction: no admin on Windows
      expect(buildProblems(dir, true)).toEqual([]);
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
