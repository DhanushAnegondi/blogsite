import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// #268: the e04 series scripts take SERIES (default /series/pipelines) and the rise script skips, with a reason, on a
// series too short to scroll. The preflight of series and rise runs before any browser starts, so a stub server stands
// in for the site; the folder script has no preflight, so its default and override are read from the source.
const root = path.resolve(__dirname, '../..');
const script = (name: string) => path.join(root, 'tests/e2e', name);
const tmp = mkdtempSync(path.join(tmpdir(), 'blogsite-series-env-'));

let server: Server;
let base = '';
let status = 200;
let memberRows = 1;
const asked: string[] = [];

beforeAll(async () => {
  server = createServer((req, res) => {
    asked.push(req.url ?? '');
    res.writeHead(status, { 'content-type': 'text/html', 'cache-control': 's-maxage=31536000' });
    res.end(`<main>${'<a data-series-member="true" href="/x">row</a>'.repeat(memberRows)}</main>`);
  });
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(() => {
  server.close();
  rmSync(tmp, { recursive: true, force: true });
});

function run(name: string, env: Record<string, string>): Promise<{ code: number | null; out: string }> {
  return new Promise((resolve) => {
    const p = spawn('bash', [script(name)], { cwd: tmp, env: { ...process.env, BASE_URL: base, SHOTS_DIR: tmp, ...env } });
    let out = '';
    p.stdout.on('data', (d) => (out += d));
    p.on('close', (code) => resolve({ code, out }));
  });
}

describe('e04 series scripts take SERIES', () => {
  it('rise skips with its reason and exits 0 on a series under 18 members, asking for the SERIES it was given', async () => {
    asked.length = 0;
    status = 200;
    memberRows = 1;
    const { code, out } = await run('e04-rise.sh', { SERIES: '/series/system-design-de' });
    expect(out).toContain('SKIP rise: needs >= 18 member rows, series has 1');
    expect(code).toBe(0);
    expect(asked[0]).toBe('/series/system-design-de');
  }, 30_000);

  it('rise and series still fail when the page is not served, so a dead server never skips', async () => {
    status = 404;
    for (const name of ['e04-rise.sh', 'e04-series.sh']) {
      asked.length = 0;
      const { code, out } = await run(name, { SERIES: '/series/nope' });
      expect(out, name).toContain('FAIL preflight');
      expect(out, name).toContain('/series/nope');
      expect(code, name).toBe(1);
      expect(asked[0], name).toBe('/series/nope');
    }
    status = 200;
  }, 30_000);

  it('all three scripts default SERIES to /series/pipelines and let the environment override it', () => {
    for (const name of ['e04-series.sh', 'e04-folder.sh', 'e04-rise.sh']) {
      expect(readFileSync(script(name), 'utf8'), name).toContain('SERIES="${SERIES:-/series/pipelines}"');
    }
  });
});
