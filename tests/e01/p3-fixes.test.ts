import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import IndexList from '../../src/components/shell/index-list';
import type { IndexRowData } from '../../src/components/shell/index-row';
import PreviewPane from '../../src/components/shell/preview-pane';

const root = path.resolve(__dirname, '../..');
const read = (file: string) => readFileSync(path.join(root, file), 'utf8');
const walk = (dir: string): string[] =>
  readdirSync(path.join(root, dir)).flatMap((n) => {
    const rel = `${dir}/${n}`;
    return statSync(path.join(root, rel)).isDirectory() ? walk(rel) : [rel];
  });

const longSeries: IndexRowData = {
  slug: 'a',
  href: '/writing/a',
  title: 'A title',
  series: 'System Design DE',
  seriesSlug: 'system-design-de',
  summary: 'Summary.',
  sticker: 'hello',
  showSeries: true,
  initial: 'A',
  date: '2026-11-01',
  dateLabel: '1 Nov 2026',
};

describe('#131 type weights stay 400/500 (design.md Base system)', () => {
  it('the title role token is weight 500', () => {
    expect(read('app/globals.css')).toMatch(/--text-title--font-weight:\s*500;/);
  });
  it('no chrome file asks for weight 600/700 or semibold/bold', () => {
    const offenders = [...walk('app'), ...walk('src')]
      .filter((f) => /\.(tsx?|css)$/.test(f))
      .filter((f) => /font-(semibold|bold|extrabold|black)|font-weight:\s*[6-9]00|--[a-z-]*font-weight:\s*[6-9]00/.test(read(f)));
    expect(offenders).toEqual([]);
  });
});

