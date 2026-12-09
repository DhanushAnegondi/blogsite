import { readFileSync } from 'node:fs';
import path from 'node:path';
import { renderToStaticMarkup } from 'react-dom/server';
import { createElement } from 'react';
import { describe, expect, it } from 'vitest';
import { readCollection } from '../../src/content/index';
import { compileMdx } from '../../src/content/mdx/compile';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');

// The real file, through the loader's own reader (AD-2): content/about.mdx sits at the content root.
const about = () => readCollection('.', path.join(root, 'content')).find((e) => e.slug === 'about');

// Numbers the note may state, each traced to a README it names (AC-3). System-Design-DE README, "What is in it":
// "112 topics in 9 tracks".
const SOURCED_NUMBERS = new Set(['112', '9']);

describe('about.mdx (E01-REQ-14)', () => {
  it('exists at content/about.mdx and has a body', () => {
    expect(about()?.body.trim().length).toBeGreaterThan(200);
  });

  it('compiles with the one MDX pipeline and renders exactly one h1 and no drop cap or end card', async () => {
    const Content = await compileMdx(about()!.body);
    const html = renderToStaticMarkup(createElement(Content));
    expect(html.match(/<h1[ >]/g)).toHaveLength(1);
    expect(html).not.toMatch(/drop-cap|data-end-card|qsl/i);
  });

  it('every number in the prose traces to a README the note names (INV-17)', () => {
    const body = about()!.body;
    const numbers = [...body.replace(/\]\([^)]*\)/g, ']').matchAll(/\d[\d,.]*/g)].map((m) => m[0]);
    expect(numbers.length).toBeGreaterThan(0);
    for (const n of numbers) expect(SOURCED_NUMBERS, `number "${n}" has no source`).toContain(n);
    expect(body).toMatch(/README/);
  });

  it('has no emoji and no banned words (INV-14, voice)', () => {
    const body = about()!.body;
    expect(body).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(body).not.toMatch(/\b(empower|seamless|elevate|unlock|supercharge)/i);
    expect(body).not.toContain('!');
  });

  it('names no private repo as a link (OQ-2)', () => {
    const urls = [...about()!.body.matchAll(/https?:\/\/[^\s)]+/g)].map((m) => m[0]);
    for (const u of urls) expect(u).toBe('https://github.com/DhanushAnegondi/System-Design-DE');
  });
});

describe('render error fallback (E01-REQ-33)', () => {

  it('error.tsx is a client boundary; the shared block has the calm line, a reload control and an index link', () => {
    expect(read('app/error.tsx').startsWith("'use client'")).toBe(true);
    const block = read('src/components/shell/render-error.tsx');
    expect(block).toContain('This page broke while loading');
    expect(block).toMatch(/Reload/);
    expect(block).toMatch(/href="\/"/);
    expect(block).toMatch(/Go to the index/);
  });

  it('global-error.tsx renders its own html and body (the root layout is gone when it shows)', () => {
    const globalError = read('app/global-error.tsx');
    expect(globalError.startsWith("'use client'")).toBe(true);
    expect(globalError).toMatch(/<html[\s>]/);
    expect(globalError).toMatch(/<body[\s>]/);
    expect(globalError).toContain('<RenderError />');
  });

  it('neither shows the error message or stack (no stack trace in production)', () => {
    for (const src of [read('app/error.tsx'), read('app/global-error.tsx'), read('src/components/shell/render-error.tsx')]) {
      expect(src).not.toMatch(/error\.(message|stack)/);
    }
  });

  it('uses no 600/700 weights (design.md: hierarchy by 400/500 and colour)', () => {
    for (const src of [read('app/error.tsx'), read('app/global-error.tsx'), read('src/components/shell/render-error.tsx'), read('app/about/page.tsx')]) {
      expect(src).not.toMatch(/font-(semibold|bold|extrabold|black)/);
    }
  });

  it('the dev-only lab route is gated like the other labs', () => {
    expect(read('app/lab/layout.tsx')).toContain("process.env.NODE_ENV === 'production' && process.env.ENABLE_E2E_ROUTES !== '1'");
  });
});
