import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// Issue 75: POST /api/suggestions reads multipart text + images and answers ok or a reason.
// The route is imported lazily so a missing module fails its own tests (RED), not the suite.
const load = () => import('../../app/api/suggestions/route');
const URL_ = 'http://localhost/api/suggestions';
const PNG = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const png = (n: number, name = 'a.png') => {
  const b = new Uint8Array(PNG.length + n);
  b.set(PNG);
  return new File([b], name, { type: 'image/png' });
};
const form = (text: string | null, files: (File | string)[] = []) => {
  const f = new FormData();
  if (text !== null) f.set('text', text);
  for (const x of files) f.append('image', x);
  return f;
};
const send = async (init: RequestInit) => {
  const { POST } = await load();
  return POST(new Request(URL_, { method: 'POST', ...init }));
};
const post = (f: FormData) => send({ body: f });

let dir: string;
const md = () => join(dir, 'suggestions.md');

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'sugg-route-'));
  vi.stubEnv('ENABLE_SUGGESTIONS', '1');
  vi.stubEnv('SUGGESTIONS_DIR', dir);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
  rmSync(dir, { recursive: true, force: true });
});

describe('route', () => {
  it('empty submit is 400', async () => {
    const res = await post(form('   '));
    expect(res.status).toBe(400);
    const body = await res.json();
    expect(body.ok).toBe(false);
    expect(typeof body.reason).toBe('string');
    expect(body.reason).not.toBe('');
    expect(existsSync(md())).toBe(false);

    // an image part sent as a string is not a file
    expect((await post(form('', ['not a file']))).status).toBe(400);

    // not multipart: formData() throws, which is a 400, never a 500
    const json = await send({ headers: { 'content-type': 'application/json' }, body: '{"text":"hi"}' });
    expect(json.status).toBe(400);
    expect((await json.json()).ok).toBe(false);
    const empty = await send({});
    expect(empty.status).toBe(400);
    expect((await empty.json()).ok).toBe(false);
    expect(existsSync(md())).toBe(false);
  });

  it('ok response', async () => {
    const res = await post(form('two words', [png(100)]));
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toEqual({ ok: true, heading: expect.stringMatching(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/), words: 2, images: 1 });
    expect(readFileSync(md(), 'utf8')).toContain('## ' + body.heading);
  });

  it('limits', async () => {
    const five = await post(form('x', Array.from({ length: 5 }, () => png(10))));
    expect(five.status).toBe(400);
    expect((await five.json()).reason).toMatch(/\S/);

    const long = await post(form('a'.repeat(10_001)));
    expect(long.status).toBe(400);
    expect((await long.json()).ok).toBe(false);

    const bad = await post(form('x', [new File(['plain text'], 'x.png', { type: 'image/png' })]));
    expect(bad.status).toBe(400);
    expect((await bad.json()).reason).toMatch(/\S/);
    expect(existsSync(md())).toBe(false);

    // edges: exactly 10,000 characters and exactly 4 images pass
    expect((await post(form('a'.repeat(10_000)))).status).toBe(200);
    const four = await post(form('x', Array.from({ length: 4 }, () => png(10))));
    expect(four.status).toBe(200);
    expect((await four.json()).images).toBe(4);
  });

  it('flag check repeated', async () => {
    vi.stubEnv('ENABLE_SUGGESTIONS', '0');
    const res = await post(form('hello'));
    expect(res.status).toBe(404);
    expect(existsSync(md())).toBe(false);
  });

  it('answers text plus a 1 MB image under 400ms', async () => {
    const f = form('hello', [png(1024 * 1024)]);
    const t = performance.now();
    const res = await post(f);
    expect(performance.now() - t).toBeLessThan(400);
    expect(res.status).toBe(200);
  });

  it('writer failure is 500 without the cause', async () => {
    const file = join(dir, 'a-file');
    writeFileSync(file, 'x');
    vi.stubEnv('SUGGESTIONS_DIR', file);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await post(form('x'));
    expect(res.status).toBe(500);
    const text = await res.text();
    expect(JSON.parse(text)).toEqual({ ok: false, reason: 'the file could not be written' });
    expect(text).not.toContain(dir);
    expect(log).toHaveBeenCalled();
  });
});
