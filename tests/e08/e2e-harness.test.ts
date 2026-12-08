import { spawnSync } from 'node:child_process';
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

describe('e06-response.sh empty-got diagnostics (issue 353)', () => {
  const sh = read('tests/e2e/e06-response.sh');
  const checkFn = /^check\(\) \{[\s\S]*?^\}$/m.exec(sh)?.[0] ?? '';
  const evFn = /^ev\(\) .*$/m.exec(sh)?.[0] ?? '';
  const freshFn = /^fresh\(\) \{[\s\S]*?^\}$/m.exec(sh)?.[0] ?? '';

  it('an eval that returns nothing and writes nothing does not cite an earlier command stderr', () => {
    // The real check() and ev(), with ab() stubbed: a stale line sits in the stderr file, then one eval prints nothing.
    const script = [
      'set -uo pipefail',
      'EVERR="$(mktemp -d)/ev.err"',
      'echo "x Navigation failed: net::ERR_ABORTED" >> "$EVERR"',
      'ab() { cat > /dev/null; }',
      checkFn,
      evFn,
      'got="$(ev "return 1")"',
      'check "probe" "got $got" false',
    ].join('\n');
    const out = spawnSync('bash', ['-s'], { input: script, encoding: 'utf8' }).stdout;
    expect(out).toContain('FAIL probe: got nothing');
    expect(out).not.toContain('ERR_ABORTED');
  });

  it('ev() truncates the stderr file per call and fresh() writes its own file', () => {
    expect(evFn).toContain('2>"$EVERR"');
    expect(evFn).not.toContain('2>>');
    expect(freshFn).toContain('$EVERR.open');
    expect(freshFn).not.toMatch(/\$EVERR[^.]/);
  });
});

describe('uj-4.sh browser warm-up (issues 329, 354)', () => {
  const sh = read('tests/e2e/uj-4.sh');
  const warm = /# warm-up by browser[\s\S]*?\n\s*h0=/.exec(sh)?.[0] ?? '';

  it('prints one FAIL warm-up line when the rail click did not reach /suggestions', () => {
    const afterWait = warm.slice(warm.indexOf('\n', warm.lastIndexOf('ab wait'))); // the lines after the last wait
    expect(warm).not.toBe('');
    expect(afterWait).toContain('location.pathname');
    expect(afterWait).toMatch(/check "warm-up|FAIL warm-up/);
  });
});

describe('e06-response.sh retried text is unique per run (issue 355)', () => {
  const sh = read('tests/e2e/e06-response.sh');
  const bare = /retry me please(?! (\$RUN|" \+ RUN))/g;

  it('every use of the retried text carries the run token, so a second run in one folder counts its own line once', () => {
    expect(sh.match(/retry me please/g)?.length).toBeGreaterThanOrEqual(3);
    expect(sh.match(bare)).toBeNull();
    expect(sh).toMatch(/^RUN="\$\$-\$\(date \+%s\)"/m);
    expect(sh).toContain("const RUN = '$RUN';");
  });
});
