import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { existsSync, readFileSync } from 'node:fs';
import { getArticles } from '../../src/content';
import { plateTarget } from '../../src/components/shell/highlight-plate';
import IndexList from '../../src/components/shell/index-list';
import { buildIndexRows } from '../../src/components/shell/index-row';

const fixtures = path.resolve(__dirname, '../fixtures/index-content');
const rows = () => buildIndexRows(getArticles(fixtures));
const root = path.resolve(__dirname, '../..');

describe('plateTarget (E01-REQ-10, INV-5)', () => {
  it('follows whichever input moved last, and falls back to the other when it leaves', () => {
    expect(plateTarget('a', 'b', 'hover')).toBe('a');
    expect(plateTarget('a', 'b', 'focus')).toBe('b');
    expect(plateTarget(null, 'b', 'hover')).toBe('b');
    expect(plateTarget('a', null, 'focus')).toBe('a');
  });

  it('is empty when pointer and focus are both gone', () => {
    expect(plateTarget(null, null, 'hover')).toBeNull();
    expect(plateTarget(null, null, null)).toBeNull();
  });
});

describe('no preview pane on the index (#177: the reference has none; it was the grey cover box)', () => {
  it('the pane component is gone and the list imports no cover', () => {
    expect(existsSync(path.join(root, 'src/components/shell/preview-pane.tsx'))).toBe(false);
    const list = readFileSync(path.join(root, 'src/components/shell/index-list.tsx'), 'utf8');
    expect(list).not.toMatch(/preview|Cover/i);
  });
});

describe('IndexList plate (E01-REQ-10, AC-1; #177 dot plate)', () => {
  const html = renderToStaticMarkup(createElement(IndexList, { rows: rows() }));

  it('renders exactly one plate node, hidden from assistive tech', () => {
    expect(html.match(/data-plate/g)).toHaveLength(1);
    expect(html).toMatch(/<div[^>]*data-plate[^>]*aria-hidden="true"/);
  });

  it('slides on transform for the plate duration and curve, from tokens', () => {
    expect(html).toContain('duration-(--dur-plate)');
    expect(html).toContain('ease-(--ease)');
    expect(html).toContain('transition-[transform,height,opacity]');
  });

  it('is the dot-grid plate with an inset hairline on the 6px row radius, never a filled tile', () => {
    const plate = html.match(/<div[^>]*data-plate[^>]*>/)![0];
    expect(plate).toContain('dot-plate');
    expect(plate).toContain('rounded-row');
    expect(plate).not.toMatch(/bg-tile|border-b-2/);
  });

  it('renders no preview pane and no series link at any width', () => {
    expect(html).not.toContain('data-preview');
    expect(html).not.toContain('/series/');
  });
});
