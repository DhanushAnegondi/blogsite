import { afterEach, describe, expect, it } from 'vitest';
import { closeServer, run, serve } from './helpers.ts';

// Issue 281: console.sh and widths.sh drop the route's own Document request, so a dead route read as PASS.
afterEach(closeServer);

describe('release scripts see a dead route (issue 281)', () => {
  it.each(['console.sh', 'widths.sh'])('%s fails a listed route whose own document answers 404', async (file) => {
    const out = await run(file, { BASE_URL: await serve({ '/writing/does-not-exist': 404 }), ROUTES: '/writing/does-not-exist' });
    expect(out.status).toBe(1);
    expect(out.stdout).toMatch(/FAIL .*\/writing\/does-not-exist.* 404/);
  }, 60_000); // a machine with agent-browser starts a browser before the first route, ~15s
});
