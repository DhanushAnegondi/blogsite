import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// E02 retro A8 (#204): two runs of one script in one worktree shared a browser session, and `cmd | grep -q` under pipefail
// flips to failure when grep exits at the first match and cmd dies on SIGPIPE.
const dir = new URL('../e2e/', import.meta.url);
const scripts = readdirSync(dir).filter((f) => f.endsWith('.sh'));
const lines = (f: string) => readFileSync(new URL(f, dir), 'utf8').split('\n');

describe('e2e scripts (retro A8)', () => {
  it('finds the scripts it checks', () => {
    expect(scripts.length).toBeGreaterThanOrEqual(40);
  });

  it('every script names its browser session per run: --prefix <name>-$$', () => {
    const bad = scripts.filter((f) => !lines(f).some((l) => /^SESSION="\$\(agent-browser session id [^)]*--prefix [\w-]+-\$\$\)"/.test(l)));
    expect(bad).toEqual([]);
  });

  it('no script pipes into grep -q', () => {
    const hits = scripts.flatMap((f) =>
      lines(f).flatMap((l, i) => (!l.trimStart().startsWith('#') && /\|\s*grep\s+-\w*q/.test(l) ? [`${f}:${i + 1}`] : [])),
    );
    expect(hits).toEqual([]);
  });

  it('e01-rise.sh waits for a row to rise in a bounded loop (#219)', () => {
    const hits = lines('e01-rise.sh').flatMap((l, i) => (/while\s*\(\s*getComputedStyle\([^)]*\)\.opacity/.test(l) ? [`e01-rise.sh:${i + 1}`] : []));
    expect(hits).toEqual([]);
  });
});
