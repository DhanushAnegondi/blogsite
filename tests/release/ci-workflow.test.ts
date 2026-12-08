import { readFileSync } from 'node:fs';
import yaml from 'js-yaml';
import { afterEach, describe, expect, it } from 'vitest';
import { closeServer, run, serve } from './helpers.ts';

// Issue 282: CI runs on every PR and smoke-tests every public route.
type Step = { name?: string; run?: string; if?: string };
const workflow = yaml.load(readFileSync(new URL('../../.github/workflows/ci.yml', import.meta.url), 'utf8')) as {
  on: { push: { branches: string[] }; pull_request: { branches?: string[] } | null };
  jobs: Record<string, { name: string; steps: Step[] }>;
};
const steps = workflow.jobs.ci.steps;
const indexOf = (re: RegExp) => steps.findIndex((s) => re.test(s.run ?? ''));

describe('ci.yml (issue 282)', () => {
  it('keeps the required job name ci (AC-1)', () => {
    expect(workflow.jobs.ci.name).toBe('ci');
  });

  it('runs on every pull request, whatever the base, and on pushes to main, feat and story branches (AC-1)', () => {
    expect(workflow.on.pull_request?.branches).toBeUndefined();
    expect(workflow.on.push.branches).toEqual(expect.arrayContaining(['main', 'feat/**', 'story/**']));
  });

  it('has no package.json skip branch: no step is conditional (AC-2)', () => {
    expect(steps.filter((s) => s.if)).toEqual([]);
    expect(JSON.stringify(steps)).not.toMatch(/package\.json on this commit|steps\.pkg/);
  });

  it('smoke-tests the started build after npm run build (AC-3)', () => {
    const build = indexOf(/npm run build/);
    const smoke = indexOf(/tests\/release\/smoke\.sh/);
    expect(build).toBeGreaterThan(-1);
    expect(smoke).toBeGreaterThan(build);
    expect(steps[smoke].run).toMatch(/next start/);
  });

  it('audits runtime dependencies for high advisories (AC-4)', () => {
    expect(indexOf(/npm audit --omit=dev --audit-level=high/)).toBeGreaterThan(-1);
  });
});

afterEach(closeServer);

describe('tests/release/smoke.sh (issue 282 AC-3, AC-5)', () => {
  it('prints one PASS line per route and exits 0 when every route, the probe and the favicon answer as expected', async () => {
    const out = await run('smoke.sh', { BASE_URL: await serve() });
    expect(out.status).toBe(0);
    const lines = out.stdout.split('\n').filter((l) => l.startsWith('PASS'));
    expect(lines.length).toBeGreaterThanOrEqual(8);
    expect(out.stdout).toMatch(/PASS \/no-signal-probe 404/);
    expect(out.stdout).toMatch(/PASS \/writing\/a 200/);
    expect(out.stdout).toMatch(/PASS \/favicon\.ico 200/);
  });

  it('fails when /favicon.ico answers 404 (the mutation of issue 280)', async () => {
    const out = await run('smoke.sh', { BASE_URL: await serve({ '/favicon.ico': 404 }) });
    expect(out.status).toBe(1);
    expect(out.stdout).toMatch(/FAIL \/favicon\.ico 404 \(want 200\)/);
  });

  it('fails when one page answers 500', async () => {
    const out = await run('smoke.sh', { BASE_URL: await serve({ '/about': 500 }) });
    expect(out.status).toBe(1);
    expect(out.stdout).toMatch(/FAIL \/about 500 \(want 200\)/);
  });

  it('fails when the 404 probe answers 200', async () => {
    const out = await run('smoke.sh', { BASE_URL: await serve({ '/no-signal-probe': 200 }) });
    expect(out.status).toBe(1);
    expect(out.stdout).toMatch(/FAIL \/no-signal-probe 200 \(want 404\)/);
  });
});
