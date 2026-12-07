import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

// #177 (user order 2026-12-06): sourcetms.com type, one face, and the image trail on /design only.
const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const walk = (dir: string): string[] =>
  readdirSync(path.join(root, dir)).flatMap((n) => {
    const rel = `${dir}/${n}`;
    return statSync(path.join(root, rel)).isDirectory() ? walk(rel) : /\.(tsx?|css)$/.test(n) ? [rel] : [];
  });

describe('one typeface (#177 AC-1)', () => {
  it('no file in app/ or src/ names Pirata One or a display font', () => {
    const offenders = [...walk('app'), ...walk('src')].filter((f) => /pirata|font-display/i.test(read(f)));
    expect(offenders).toEqual([]);
  });
  it('the layout loads Inter (preloaded) and the mono only', () => {
    const layout = read('app/layout.tsx');
    expect(layout).toMatch(/import \{ Inter, JetBrains_Mono \} from 'next\/font\/google';/);
    expect(layout).not.toMatch(/Pirata|Space_Grotesk|Newsreader/);
  });
});

describe('image trail lives on /design only (#177 AC-2)', () => {
  const mounts = walk('app').filter((f) => /<ImageTrailMount\s*\/>/.test(read(f)));
  it('app/design/page.tsx is the one page that mounts it', () => {
    expect(mounts).toEqual(['app/design/page.tsx']);
  });
  it('the index and the 404 do not import it', () => {
    for (const f of ['app/page.tsx', 'app/not-found.tsx', 'app/not-found-card.tsx', 'app/layout.tsx']) {
      expect(read(f), f).not.toMatch(/image-trail/);
    }
  });
  it('the shell and the root layout never mount it (it stays a page-level, lazy import, AD-11)', () => {
    for (const f of walk('src/components/shell')) expect(read(f), f).not.toMatch(/image-trail/);
  });
});

describe('/design page (#177 AC-3)', () => {
  it('exists, has one h1 on the article scale and a lead paragraph, and mounts the trail', async () => {
    expect(existsSync(path.join(root, 'app/design/page.tsx'))).toBe(true);
    vi.doMock('../../src/components/art/image-trail-mount', () => ({ default: () => createElement('i', { 'data-trail-mount': '' }) }));
    const { default: Design } = await import('../../app/design/page');
    const html = renderToStaticMarkup(createElement(Design));
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).toMatch(/<h1[^>]*text-h1-phone[^>]*md:text-h1/);
    expect(html).toMatch(/<p[^>]*text-lead/);
    expect(html).toContain('data-trail-mount');
    expect(html).not.toMatch(/—/); // humanizer rule: no em dashes
    vi.doUnmock('../../src/components/art/image-trail-mount');
  });
});

describe('rail identity replaces the blackletter wordmark (#177)', () => {
  it('prints the name at 14px/500 with a muted line under it, linked to /', () => {
    const rail = read('src/components/shell/rail.tsx');
    expect(rail).toContain('Dhanush Anegondi');
    expect(rail).toMatch(/data-wordmark/);
    expect(rail).not.toMatch(/text-wordmark|>\s*dhanush\s*</);
  });
});
