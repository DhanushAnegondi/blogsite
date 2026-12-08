import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

// source.md is local-only (the repo allow-list does not track it). SOURCE_MD points at it from a worktree or CI.
const root = fileURLToPath(new URL('../..', import.meta.url));
const explicit = process.env.SOURCE_MD;
const path = explicit ?? join(root, 'source.md');
const present = existsSync(path);

type Row = { component: string; use: string; status: string };

function componentRows(md: string): Row[] {
  const start = md.search(/^## Components\s*$/m);
  if (start < 0) throw new Error(`${path}: no "## Components" heading`);
  const rest = md.slice(start).split(/\r?\n/).slice(1);
  const rows: Row[] = [];
  for (const line of rest) {
    if (/^## /.test(line)) break;
    if (!line.startsWith('|')) continue;
    const cells = line.replace(/^\||\|\s*$/g, '').split('|').map((c) => c.trim());
    if (cells.length !== 5) throw new Error(`${path}: Components row has ${cells.length} cells, want 5: ${line.slice(0, 60)}`);
    if (/^-+$/.test(cells[0]) || cells[0] === 'Component') continue;
    rows.push({ component: cells[0], use: cells[2], status: cells[4] });
  }
  return rows;
}

function rowNamed(rows: Row[], name: string): Row {
  const hit = rows.find((r) => r.component.toLowerCase().startsWith(name.toLowerCase()));
  if (!hit) throw new Error(`${path}: no Components row named "${name}"`);
  return hit;
}

// An explicit SOURCE_MD that does not exist is a mistake, never a skip.
if (explicit && !present) {
  describe('source', () => {
    it('SOURCE_MD file exists', () => {
      throw new Error(`SOURCE_MD=${explicit} does not exist`);
    });
  });
}

describe.skipIf(!present)(present ? 'source' : `source (skipped: ${path} absent, set SOURCE_MD to run)`, () => {
  const rows = present ? componentRows(readFileSync(path, 'utf8')) : [];

  it('parses the Components table (not vacuous)', () => {
    // The table has 25 rows (header and rule excluded); the UX spec counts 18 kept or dropped components.
    expect(rows.length).toBeGreaterThanOrEqual(18);
  });

  it('dither cursor dropped with reason', () => {
    const { status } = rowNamed(rows, 'Dither cursor');
    const m = /^dropped \((.+)\)$/.exec(status);
    expect(m, `status must read "dropped (<reason>)", got: ${status}`).not.toBeNull();
    const reason = m![1];
    expect(reason).toContain('E05-REQ-10');
    expect(reason.length).toBeGreaterThanOrEqual(40);
  });

  it('UX use changes recorded', () => {
    const liquid = rowNamed(rows, 'Liquid button').use.toLowerCase();
    expect(liquid).toContain('suggestions submit only');
    expect(liquid).not.toContain('primary buttons');

    const stagger = rowNamed(rows, 'Stagger text').use.toLowerCase();
    expect(stagger).toContain('article h1 and summary');
    expect(stagger).toContain('series title');
    expect(stagger).not.toContain('sub headings');
  });
});
