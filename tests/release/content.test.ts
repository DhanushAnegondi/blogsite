import { readdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

const root = fileURLToPath(new URL('../..', import.meta.url));
const SOURCE_MD = process.env.SOURCE_MD;

describe('release', () => {
  // source.md is local-only (repo allow-list), so CI cannot read it: skipped there, run with SOURCE_MD set.
  it.runIf(SOURCE_MD)('source rows built or dropped', () => {
    const lines = readFileSync(SOURCE_MD!, 'utf8').split(/\r?\n/);
    const start = lines.findIndex((l) => l.trim() === '## Components');
    expect(start, 'source.md has no "## Components" section').toBeGreaterThanOrEqual(0);
    const rest = lines.slice(start + 1);
    const end = rest.findIndex((l) => l.startsWith('## '));
    const rows = (end < 0 ? rest : rest.slice(0, end))
      .filter((l) => l.trim().startsWith('|') && !/^\|\s*-/.test(l.trim()))
      .slice(1); // header row
    expect(rows.length).toBeGreaterThan(0);
    const bad = rows
      .map((row) => {
        const cells = row.trim().replace(/\|\s*$/, '').split('|').map((c) => c.trim());
        return { name: cells[1], status: cells[cells.length - 1] };
      })
      .filter(({ status }) => !(/^built\b/.test(status) || /^dropped \(.{10,}\)/.test(status)))
      .map(({ name, status }) => `${name}: ${status}`);
    expect(bad, `rows neither built nor dropped with a reason:\n${bad.join('\n')}`).toEqual([]);
  });

  it('no emoji', () => {
    // (c), (r), (tm) are Extended_Pictographic but plain text unless followed by U+FE0F.
    const vs16 = String.fromCodePoint(0xfe0f);
    const emoji = new RegExp(String.raw`\p{Extended_Pictographic}|${vs16}`, 'gu');
    const textMarks = new Set(['©', '®', '™']);
    const hits: string[] = [];
    for (const dir of ['app', 'src', 'content']) {
      const base = `${root}${dir}`;
      for (const rel of readdirSync(base, { recursive: true, encoding: 'utf8' })) {
        const file = `${base}/${rel.replaceAll('\\', '/')}`;
        if (!/\.(ts|tsx|md|mdx|json|css)$/.test(rel) || !statSync(file).isFile()) continue;
        readFileSync(file, 'utf8').split(/\r?\n/).forEach((line, i) => {
          for (const m of line.matchAll(emoji)) {
            if (textMarks.has(m[0]) && line[(m.index ?? 0) + 1] !== vs16) continue;
            hits.push(`${dir}/${rel.replaceAll('\\', '/')}:${i + 1}`);
            break;
          }
        });
      }
    }
    expect(hits, `emoji found:\n${hits.join('\n')}`).toEqual([]);
  });
});
