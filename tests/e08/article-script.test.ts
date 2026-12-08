// #270 and E07 retro R3: one article script for every article. `prepare` copies content/ with the article published and adds
// `humanized:` only when the article has none (a second key made the loader throw and the server answer 500).
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it, vi } from 'vitest';

vi.setConfig({ testTimeout: 30_000 }); // each case starts bash (slow on Windows under load), and one copies content/ four times

const root = fileURLToPath(new URL('../../', import.meta.url)).replace(/\\/g, '/');
const script = `${root}tests/e2e/article.sh`;
const sh = (cwd: string, args: string[], env: Record<string, string> = {}) =>
  spawnSync('bash', [script, ...args], { cwd, encoding: 'utf8', env: { ...process.env, ...env } });

/** A scratch cwd with a content/ copy holding one article whose frontmatter is `fm`. */
function fixture(fm: string, name = 'x'): string {
  const dir = mkdtempSync(join(tmpdir(), 'article-sh-'));
  mkdirSync(join(dir, 'content', 'writing'), { recursive: true });
  writeFileSync(join(dir, 'content', 'writing', `${name}.mdx`), `---\n${fm}\n---\nBody\n`);
  return dir;
}
const prepared = (dir: string, name = 'x') => readFileSync(join(dir, 'scratch', `article-${name}-content`, 'writing', `${name}.mdx`), 'utf8');
const realSlugs = () => readdirSync(join(root, 'content', 'writing')).filter((f) => f.endsWith('.mdx')).map((f) => f.replace(/\.mdx$/, ''));
const count = (text: string, key: string) => text.split('\n').filter((l) => l.startsWith(`${key}:`)).length;

describe('tests/e2e/article.sh', () => {
  it('replaces the four per-article copies', () => {
    const e2e = readdirSync(join(root, 'tests', 'e2e'));
    expect(e2e.filter((f) => /^e07-(sde|dma|stp|rsn)\.sh$/.test(f))).toEqual([]);
    expect(existsSync(script)).toBe(true);
  });

  it('with no or an unknown slug it exits 2 and lists the slugs of content/writing', () => {
    const slugs = realSlugs();
    expect(slugs.length).toBeGreaterThanOrEqual(4);
    for (const args of [[], ['no-such-article']]) {
      const r = sh(root, args);
      expect(r.status).toBe(2);
      for (const s of slugs) expect(r.stdout).toContain(s);
    }
  });

  it('prepare publishes a draft and adds humanized once', () => {
    const dir = fixture('title: X\nstatus: draft');
    expect(sh(dir, ['prepare', 'x']).status).toBe(0);
    const out = prepared(dir);
    expect([count(out, 'status'), count(out, 'humanized')]).toEqual([1, 1]);
    expect(out).toContain('status: published');
  });

  it('prepare keeps one humanized key when the article already has it', () => {
    const dir = fixture('title: X\nstatus: published\nhumanized: 2026-12-01');
    expect(sh(dir, ['prepare', 'x']).status).toBe(0);
    const out = prepared(dir);
    expect(count(out, 'humanized')).toBe(1);
    expect(out).toContain('humanized: 2026-12-01');
  });

  it('prepare fails with a message when the article has no status line', () => {
    const dir = fixture('title: X');
    const r = sh(dir, ['prepare', 'x']);
    expect(r.status).toBe(1);
    expect(r.stdout).toContain("no 'status:' line");
  });

  it('prepare gives every real article exactly one status and one humanized key', () => {
    for (const slug of realSlugs()) {
      const dir = mkdtempSync(join(tmpdir(), 'article-sh-'));
      const r = sh(dir, ['prepare', slug], { CONTENT_SRC: `${root}content` });
      expect(r.status, slug).toBe(0);
      const out = prepared(dir, slug);
      expect([slug, count(out, 'status'), count(out, 'humanized')]).toEqual([slug, 1, 1]);
    }
  });
});
