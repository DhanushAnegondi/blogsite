import { NextRequest, type NextResponse } from 'next/server';
import { getRewrittenUrl, isRewrite } from 'next/experimental/testing/server';
import { afterEach, describe, expect, it, vi } from 'vitest';

// Issue 74, AD-15: /suggestions and /api/suggestions answer 404 unless ENABLE_SUGGESTIONS=1 and the request is local.
// The modules are imported lazily inside each test so a missing proxy.ts fails its own tests (RED), not the suite.
const loadProxy = () => import('../../proxy');
const req = (path: string, headers: Record<string, string> = {}, method = 'GET') =>
  new NextRequest('http://localhost:3101' + path, { method, headers: { host: 'localhost:3101', ...headers } });

async function answers(headers: Record<string, string> = {}) {
  const { proxy } = await loadProxy();
  const page = (await proxy(req('/suggestions', headers))) as NextResponse;
  const api = (await proxy(req('/api/suggestions', headers, 'POST'))) as NextResponse;
  return { page, api };
}

const passes = (r: NextResponse) => r.headers.get('x-middleware-next') === '1';

function expectBlocked({ page, api }: { page: NextResponse; api: NextResponse }) {
  expect(isRewrite(page)).toBe(true);
  expect(new URL(getRewrittenUrl(page)!).pathname).not.toBe('/suggestions');
  expect(passes(page)).toBe(false);
  expect(api.status).toBe(404);
  expect(passes(api)).toBe(false);
}

function expectOpen({ page, api }: { page: NextResponse; api: NextResponse }) {
  expect(passes(page)).toBe(true);
  expect(isRewrite(page)).toBe(false);
  expect(passes(api)).toBe(true);
}

afterEach(() => vi.unstubAllEnvs());

describe('gate', () => {
  it('off unless flag is 1', async () => {
    for (const value of [undefined, '0', 'true']) {
      vi.stubEnv('ENABLE_SUGGESTIONS', value);
      expectBlocked(await answers());
    }
    vi.stubEnv('ENABLE_SUGGESTIONS', '1');
    expectOpen(await answers());

    // The page repeats the check (defence in depth): with the flag off it calls notFound().
    vi.stubEnv('ENABLE_SUGGESTIONS', '0');
    const { default: SuggestionsPage } = await import('../../app/suggestions/page');
    expect(() => SuggestionsPage()).toThrow(expect.objectContaining({ digest: 'NEXT_HTTP_ERROR_FALLBACK;404' }));

    const { config } = await loadProxy();
    expect(config.matcher).toEqual(['/suggestions', '/suggestions/:path*', '/api/suggestions', '/api/suggestions/:path*']);
  });

  it('loopback only', async () => {
    expect(req('/suggestions', { host: 'example.com' }).headers.get('host')).toBe('example.com'); // undici keeps Host
    vi.stubEnv('ENABLE_SUGGESTIONS', '1');
    for (const host of ['example.com', 'localhost.example.com', '127.0.0.2:3101', '192.168.1.20:3101']) {
      expectBlocked(await answers({ host }));
    }
    for (const host of ['localhost:3101', '127.0.0.1:3101', '[::1]:3101', 'localhost']) {
      expectOpen(await answers({ host }));
    }
    for (const origin of ['http://evil.test', 'null', 'http://localhost.evil.test:3101']) {
      expectBlocked(await answers({ origin }));
    }
    expectOpen(await answers({ origin: 'http://localhost:3101' }));

    // No Host header at all: blocked.
    const { proxy } = await loadProxy();
    const bare = new NextRequest('http://localhost:3101/api/suggestions', { method: 'POST' });
    bare.headers.delete('host');
    expect(bare.headers.get('host')).toBeNull();
    expect(((await proxy(bare)) as NextResponse).status).toBe(404);
  });
});
