import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import Cover, { type CoverVariant } from '../../src/components/art/cover';
import EmptyState from '../../src/components/art/empty-state';
import Sticker, { type StickerId, type StickerSize } from '../../src/components/art/sticker';

const root = fileURLToPath(new URL('../..', import.meta.url));
const read = (f: string) => readFileSync(join(root, f), 'utf8');
const attr = (tag: string, name: string) => tag.match(new RegExp(`\\s${name}="([^"]*)"`, 'i'))?.[1];
const imgs = (html: string) => html.match(/<img\b[^>]*>/g) ?? [];

// EXPERIENCE.md#covers: preview 280x350, header 180x225, phone 96x120, folder 160x200 (4:5).
const COVERS: [CoverVariant, number, number][] = [
  ['preview', 280, 350],
  ['header', 180, 225],
  ['phone', 96, 120],
  ['folder', 160, 200],
];
const SIZES: StickerSize[] = [56, 64, 72, 96, 120, 160, 280];
const IDS: StickerId[] = ['bloom', 'click-go', 'gogo', 'hello', 'move-it', 'nice', 'sweet', 'wow', 'yay', 'zoom'];

describe('art', () => {
  describe.each(COVERS)('cover markup is pre-sized (%s)', (variant, width, height) => {
    const html = renderToStaticMarkup(createElement(Cover, { slug: 'a-post', title: 'A post', variant }));
    const [img] = imgs(html);
    it('is a plain img with its width, height and 1x/2x srcset', () => {
      expect(imgs(html)).toHaveLength(1);
      expect(attr(img, 'width')).toBe(String(width));
      expect(attr(img, 'height')).toBe(String(height));
      expect(attr(img, 'src')).toBe('/covers/a-post@1x.webp');
      expect(attr(img, 'srcset')).toBe('/covers/a-post@1x.webp 1x, /covers/a-post@2x.webp 2x');
    });
    it('decodes async and loads lazily', () => {
      expect(attr(img, 'decoding')).toBe('async');
      expect(attr(img, 'loading')).toBe('lazy');
    });
    it('reserves its box before the image arrives, with the 4px corners', () => {
      expect(html).toContain(`width:${width}px`);
      expect(html).toContain(`height:${height}px`);
      expect(html).toMatch(/\brounded-cover\b/);
      expect(html).toContain('role="img"');
      expect(html).toContain('aria-label="Cover for A post"');
      // A missing file paints this ::after over the broken-image icon (a loaded image paints no pseudo-element).
      expect(img).toMatch(/class="[^"]*\bafter:absolute\b[^"]*\bafter:bg-gray-5\b/);
    });
  });

  it('cover priority loads at once and asks for high fetch priority', () => {
    const [img] = imgs(renderToStaticMarkup(createElement(Cover, { slug: 'a', title: 'A', variant: 'preview', priority: true })));
    expect(attr(img, 'loading')).toBeUndefined();
    expect(attr(img, 'fetchpriority')).toBe('high');
    expect(attr(img, 'decoding')).toBe('async');
  });

  describe.each(SIZES)('sticker is decorative and tilted (%ipx)', (size) => {
    const [img] = imgs(renderToStaticMarkup(createElement(Sticker, { id: 'zoom', size })));
    it('has an empty alt and fixed pixel size', () => {
      expect(attr(img, 'alt')).toBe('');
      expect(attr(img, 'width')).toBe(String(size));
      expect(attr(img, 'height')).toBe(String(size));
    });
    it('carries a fixed rotation from -10 to 10 degrees, never 0', () => {
      const deg = Number(attr(img, 'style')?.match(/rotate:\s*(-?[\d.]+)deg/)?.[1]);
      expect(Number.isFinite(deg)).toBe(true);
      expect(deg).not.toBe(0);
      expect(Math.abs(deg)).toBeLessThanOrEqual(10);
    });
    it('is not shrunk by preflight max-width inside a shrink-to-fit parent', () => {
      expect(img).toMatch(/class="[^"]*\bmax-w-none\b/);
    });
    it('has no drop shadow', () => {
      expect(img).not.toMatch(/shadow/);
    });
  });

  it('sticker points at files the pipeline committed', () => {
    for (const id of IDS) {
      for (const size of SIZES) {
        const [img] = imgs(renderToStaticMarkup(createElement(Sticker, { id, size })));
        const urls = [attr(img, 'src')!, ...attr(img, 'srcset')!.split(',').map((s) => s.trim().split(' ')[0])];
        expect(urls).toContain(`/stickers/${id}-${size}@2x.webp`);
        for (const u of urls) expect(existsSync(join(root, 'public', u)), u).toBe(true);
      }
    }
  });

  it('sticker keeps a real alt when the caller gives one', () => {
    expect(attr(imgs(renderToStaticMarkup(createElement(Sticker, { id: 'wow', size: 72, alt: 'wow' })))[0], 'alt')).toBe('wow');
  });

  describe('empty state shows one sticker and one line', () => {
    const text = (html: string) => html.replace(/<img[^>]*>/g, '').replace(/<[^>]+>/g, '').replaceAll('&quot;', '"');
    const cases: [string, Parameters<typeof EmptyState>[0], string, string][] = [
      ['search', { kind: 'search', query: 'kafka' }, 'zoom', 'Nothing matches "kafka". Try a series name or one word from a title.'],
      ['series', { kind: 'series', planned: 3 }, 'bloom', 'Nothing published here yet. 3 planned.'],
      ['thread', { kind: 'thread' }, 'hello', 'Nothing logged yet. Write what you want to change.'],
    ];
    it.each(cases)('%s', (_k, props, sticker, line) => {
      const html = renderToStaticMarkup(createElement(EmptyState, props));
      expect(imgs(html)).toHaveLength(1);
      expect(imgs(html)[0]).toContain(`/stickers/${sticker}-120@1x.webp`);
      expect(attr(imgs(html)[0], 'alt')).toBe('');
      expect(attr(imgs(html)[0], 'width')).toBe('120');
      expect(text(html)).toBe(line);
    });
    it('series without a planned count drops the count sentence', () => {
      expect(text(renderToStaticMarkup(createElement(EmptyState, { kind: 'series' })))).toBe('Nothing published here yet.');
    });
    it('escapes the query', () => {
      const html = renderToStaticMarkup(createElement(EmptyState, { kind: 'search', query: '<b>x</b>' }));
      expect(html).not.toContain('<b>');
    });
  });

  it('art components stay server components with no motion runtime (shell budget)', () => {
    for (const f of ['sticker', 'cover', 'empty-state']) {
      const src = read(`src/components/art/${f}.tsx`);
      expect(src, f).not.toMatch(/['"]use client['"]/);
      expect(src, f).not.toMatch(/from ['"](motion|gsap|lenis)/);
    }
  });

  it('/lab/art is a dev-only harness read per request', () => {
    const src = read('app/lab/art/page.tsx');
    expect(src).toContain("process.env.NODE_ENV === 'production' && process.env.ENABLE_E2E_ROUTES !== '1'");
    expect(src).toMatch(/export const dynamic = 'force-dynamic';/);
  });
});
