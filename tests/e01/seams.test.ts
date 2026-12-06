import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { suggestionsEnabled } from '../../src/lib/flags';
import { onPaletteOpen, openPalette } from '../../src/lib/palette-bus';
import Cover from '../../src/components/art/cover';
import ImageTrailMount from '../../src/components/art/image-trail-mount';
import RouteLoader from '../../src/components/art/route-loader';
import Sticker from '../../src/components/art/sticker';
import PaletteRoot from '../../src/components/search/palette-root';

describe('seams', () => {
  afterEach(() => vi.unstubAllEnvs());

  it('flags follow ENABLE_SUGGESTIONS', () => {
    vi.stubEnv('ENABLE_SUGGESTIONS', undefined as unknown as string);
    expect(suggestionsEnabled()).toBe(false);
    vi.stubEnv('ENABLE_SUGGESTIONS', '0');
    expect(suggestionsEnabled()).toBe(false);
    vi.stubEnv('ENABLE_SUGGESTIONS', '1');
    expect(suggestionsEnabled()).toBe(true);
  });

  it('palette bus delivers and unsubscribes', () => {
    const first = vi.fn();
    const second = vi.fn();
    onPaletteOpen(first);
    const off = onPaletteOpen(second);
    off();
    openPalette();
    expect(first).toHaveBeenCalledTimes(1);
    expect(second).not.toHaveBeenCalled();
  });

  it('seams render with final props', () => {
    const cover = renderToStaticMarkup(
      createElement(Cover, { slug: 'a', title: 'A', variant: 'preview', priority: true }),
    );
    expect(cover).toContain('width:280px');
    expect(cover).toContain('height:350px');
    const header = renderToStaticMarkup(createElement(Cover, { slug: 'a', title: 'A', variant: 'header' }));
    expect(header).toContain('width:180px');
    expect(header).toContain('height:225px');

    expect(renderToStaticMarkup(createElement(Sticker, { id: 'zoom', size: 120, alt: 'zoom' }))).toContain('/stickers/zoom-120@1x.webp');
    expect(renderToStaticMarkup(createElement(RouteLoader, { routeTitle: 'Writing' }))).toBe('');
    expect(ImageTrailMount.length).toBe(0);
    expect(renderToStaticMarkup(createElement(ImageTrailMount))).toBe('');
    expect(renderToStaticMarkup(createElement(PaletteRoot, {}))).toBe('');
  });
});
