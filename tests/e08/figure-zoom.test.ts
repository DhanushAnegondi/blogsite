// #242 #245 #248 #262 #303 #304 #305 #307: a figure image opens a larger view, a modal dialog opened by invoker commands (no script),
// where its smallest label prints at 9px or more. Browser checks (open, Esc, focus back, wheel, Tab, Close in view) are in tests/e2e/article.sh.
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
  it('wraps the inline image in a button that opens a modal dialog by invoker command, named "Larger view: <alt>" (#307)', () => {
    const m = figure();
    const [button] = tags(m, 'button');
    const [dialog] = tags(m, 'dialog');
    expect(attr(button, 'type')).toBe('button');
    expect(attr(button, 'command')).toBe('show-modal');
    expect(attr(button, 'commandfor')).toBeTruthy();
    expect(attr(button, 'commandfor')).toBe(attr(dialog, 'id'));
    expect(attr(button, 'aria-label')).toBe('Larger view: A board');
    expect(attr(dialog, 'closedby')).toBe('any');
    expect(m).not.toMatch(/popover/);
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

  it('has a Close button that closes the dialog and takes focus when it opens; the scrim is the dialog backdrop, not a button (#305)', () => {
    const m = figure();
    const [opener, close] = tags(m, 'button');
    expect(tags(m, 'button')).toHaveLength(2);
    expect(attr(close, 'command')).toBe('close');
    expect(attr(close, 'commandfor')).toBe(attr(opener, 'commandfor'));
    expect(close).toMatch(/\sautofocus/);
  });

  it('keeps Close outside the scrolling child, and the wheel on the dialog off Lenis (#303 #304)', () => {
    const m = figure();
    const [dialog] = tags(m, 'dialog');
    const scroller = tags(m, 'div').find((t) => /overflow-auto/.test(t)) ?? '';
    expect(dialog).toMatch(/\sdata-lenis-prevent/);
    expect(dialog).not.toMatch(/overflow-auto/);
    expect(scroller).toMatch(/overscroll-contain/);
    expect(m.indexOf('>Close<')).toBeLessThan(m.indexOf(scroller));
    expect(m.indexOf(scroller)).toBeLessThan(m.lastIndexOf('<img'));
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
