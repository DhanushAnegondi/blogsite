import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { getArticles, getSeries } from '../../src/content';
import { plateTarget } from '../../src/components/shell/highlight-plate';
import IndexList from '../../src/components/shell/index-list';
import { buildIndexRows } from '../../src/components/shell/index-row';
import PreviewPane, { PREVIEW_QUERY } from '../../src/components/shell/preview-pane';

const fixtures = path.resolve(__dirname, '../fixtures/index-content');
const rows = () => buildIndexRows(getArticles(fixtures), getSeries(fixtures));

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

describe('index rows carry the preview facts (E01-REQ-11)', () => {
  it('adds summary, series slug and sticker', () => {
    const r = rows()[1];
    expect(r.summary).toBe('Summary of batch-loads.');
    expect(r.seriesSlug).toBe('pipelines');
    expect(r.sticker).toBe('hello');
  });
});

describe('PreviewPane markup (E01-REQ-11, AC-2, AC-5)', () => {
  const row = rows()[1];
  const html = renderToStaticMarkup(createElement(PreviewPane, { row, lit: false }));

  it('shows title, date, series link to /series/<series>, and summary', () => {
    expect(html).toContain(row.title);
    expect(html).toContain('10 Nov 2026');
    expect(html).toContain('href="/series/pipelines"');
    expect(html).toContain('Summary of batch-loads.');
  });

  it('keeps a fixed 280x350 cover box', () => {
    expect(html).toMatch(/data-preview-cover[^>]*>.*width:280px;height:350px/);
  });

  it('shows the corner sticker only while its row is hovered or focused', () => {
    expect(html).not.toContain('data-preview-sticker');
    expect(renderToStaticMarkup(createElement(PreviewPane, { row, lit: true }))).toContain('data-preview-sticker');
  });
});

describe('IndexList plate and pane gate (E01-REQ-10, E01-REQ-38, AC-1, AC-3)', () => {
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

  it('renders no preview pane on the server (nothing hidden-but-focusable below 1200px)', () => {
    expect(html).not.toContain('data-preview');
    expect(html).not.toContain('/series/');
  });

  it('opens the pane from 1200px', () => {
    expect(PREVIEW_QUERY).toBe('(min-width: 1200px)');
  });
});
