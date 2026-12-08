// #242 #245 #248 #262: a figure image opens a larger view (popover API, no script) where its smallest label prints at 9px or more.
// Browser checks (open, Esc, focus back, frame) are in tests/e2e/article.sh.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { mdxComponents } from '../../src/components/mdx/map';

const img = (over: Record<string, unknown> = {}) =>
  createElement('img', { src: '/w/a/board.webp', alt: 'A board', width: 984, height: 756, loading: 'lazy', decoding: 'async', ...over });
const figure = (child: unknown = img()) => renderToStaticMarkup(createElement(mdxComponents.Figure, { caption: 'cap' }, child as never));
const tags = (markup: string, name: string) => markup.match(new RegExp(String.raw`<${name}\b[^>]*>`, 'g')) ?? [];
const attr = (tag: string, name: string) => tag?.match(new RegExp(String.raw`\s${name}="([^"]*)"`, 'i'))?.[1];

describe('figure larger view', () => {
  it('wraps the inline image in a button that targets the popover panel', () => {
    const m = figure();
    const [button] = tags(m, 'button');
    const [panel] = tags(m, 'div').filter((t) => / popover/.test(t));
    expect(attr(button, 'type')).toBe('button');
    expect(attr(button, 'popovertarget')).toBeTruthy();
    expect(attr(button, 'popovertarget')).toBe(attr(panel, 'id'));
    expect(attr(panel, 'popover')).toBe('auto');
  });

  it('keeps the inline image lazy with its own width and height, and puts a second copy in the panel', () => {
    const imgs = tags(figure(), 'img');
    expect(imgs).toHaveLength(2);
    expect(attr(imgs[0], 'loading')).toBe('lazy');
    expect([attr(imgs[0], 'width'), attr(imgs[0], 'height')]).toEqual(['984', '756']);
  });

  it('opens a raster image at its natural size', () => {
    const [, big] = tags(figure(), 'img');
    expect([attr(big, 'width'), attr(big, 'height')]).toEqual(['984', '756']);
  });

  it('opens an SVG at 1.3 times its viewBox width, so 7-unit text prints at 9px', () => {
    const [, big] = tags(figure(img({ src: '/w/a/fig.svg', width: 717, height: 557 })), 'img');
    expect(Number(attr(big, 'width'))).toBeGreaterThanOrEqual(717 * 1.3);
    expect(Number(attr(big, 'height')) / Number(attr(big, 'width'))).toBeCloseTo(557 / 717, 2);
  });

  it('has a Close button and a full-size scrim button that hide the panel; Close takes focus when it opens', () => {
    const m = figure();
    const [opener, scrim, close] = tags(m, 'button');
    for (const hide of [scrim, close]) {
      expect(attr(hide, 'popovertarget')).toBe(attr(opener, 'popovertarget'));
      expect(attr(hide, 'popovertargetaction')).toBe('hide');
    }
    expect(close).toMatch(/\sautofocus/);
    expect(attr(scrim, 'tabindex')).toBe('-1'); // a click on the scrim is a click on a button, so focus stays in the panel and goes back
  });

  it('leaves a figure with no image as a plain figure', () => {
    const m = figure(createElement('p', null, 'text'));
    expect(tags(m, 'button')).toEqual([]);
    expect(m).not.toMatch(/popover/);
  });
});

describe('figure frame (issue L1, sourcetms.md img in prose)', () => {
  it('sits 32px from the prose above and below with an 8px radius on the image', () => {
    const m = figure();
    expect(tags(m, 'figure')[0]).toMatch(/\bmy-8\b/);
    expect(tags(m, 'figure')[0]).toMatch(/rounded-img/);
  });
});
