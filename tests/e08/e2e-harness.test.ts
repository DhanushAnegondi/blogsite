import { readFileSync } from 'node:fs';
import { load } from 'js-yaml';
import { describe, expect, it } from 'vitest';

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), 'utf8');

describe('e06-response.sh timeout (issues 301, 312)', () => {
  const sh = read('tests/e2e/e06-response.sh');
  const timeout = Number(/AGENT_BROWSER_DEFAULT_TIMEOUT:-(\d+)/.exec(sh)?.[1]);
  const sendCap = Number(/setTimeout\(\(\) => give\(o, entries\(\)\[before\], null\), (\d+)\)/.exec(sh)?.[1]);
  const untilCap = Number(/const until = async \(fn, ms = (\d+)\)/.exec(sh)?.[1]);

  it('one eval can wait send then until, so the client timeout is above the sum of both caps', () => {
    expect(sendCap).toBeGreaterThan(0);
    expect(untilCap).toBeGreaterThan(0);
    expect(timeout).toBeGreaterThan(sendCap + untilCap);
  });
});

describe('dashboard.yml triggers (issue 333)', () => {
  const on = (load(read('.github/workflows/dashboard.yml')) as { on: Record<string, unknown> }).on;

  it('runs on issue events, the schedule and by hand, and not on push or pull_request', () => {
    expect(Object.keys(on).sort()).toEqual(['issue_comment', 'issues', 'schedule', 'workflow_dispatch']);
  });
});

describe('uj-2.sh header port (issue 352)', () => {
  const sh = read('tests/e2e/uj-2.sh');

  it('the server the header tells the reader to start is the port the default BASE_URL reaches', () => {
    const started = /next start -p (\d+)/.exec(sh)?.[1];
    const reached = /BASE_URL:-http:\/\/localhost:(\d+)/.exec(sh)?.[1];
    expect(started).toBeDefined();
    expect(started).toBe(reached);
  });
});
