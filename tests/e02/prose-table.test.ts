import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { compileMdx } from '../../src/content/mdx/compile';
import { PROSE } from '../../src/components/prose';
import { generatedCss } from './tailwind-css';

// #226: a table in an article had no cell padding and a bold header. The reference's data table (sourcetms.md:195):
// cells `py 5.25px pr 10.5px`, `th` weight 400 in gray-11, `td` gray-12. The 12px/18px cell type is a theme token
// (`text-small`), so its computed value is read in tests/e2e/e02-article.sh, not here.
const rules = (css: string, tag: string): string =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selector]) => selector.split(/[(),\s]+/).includes(tag))
    .map(([, , body]) => body)
    .join(';');

describe('PROSE table cells (#226)', () => {
  it('th and td get the reference cell padding, 5.25px block and 10.5px end', async () => {
    const css = await generatedCss(PROSE);
    for (const tag of ['th', 'td']) {
      expect(rules(css, tag)).toMatch(/padding-block:\s*5\.25px/);
      expect(rules(css, tag)).toMatch(/padding-right:\s*10\.5px/);
    }
  });

  it('th is regular weight, not the browser bold', async () => {
    expect(rules(await generatedCss(PROSE), 'th')).toMatch(/font-weight:\s*400/);
  });
});

// #226 (round 2): the reference sets numeric columns right-aligned with tabular figures, label columns left. An author
// who writes no `--:` marker still gets that: a column whose body cells are all numbers is aligned right, th included.
const TABLE = '| Run | Rows | Time |\n|---|---|---|\n| first | 1,200 | 3.5 s |\n| second | 40 | 12 ms |\n';
const MIXED = '| A | B |\n|---|:-:|\n| 1 | x |\n| two | 3 |\n';
const RANK = '| # | n |\n|---|---|\n| 1 | 2 |\n';
const cells = (markup: string): string[] => [...markup.matchAll(/<t[hd](?=[\s>])([^>]*)>/g)].map(([, attrs]) => (/text-align:\s*right/.test(attrs) ? 'right' : 'plain'));
const render = async (source: string): Promise<string> => renderToStaticMarkup(createElement(await compileMdx(source)));

describe('article tables align numeric columns (#226)', () => {
  it('a column of numbers is right in th and td, the label column is untouched', async () => {
    expect(cells(await render(TABLE))).toEqual(['plain', 'right', 'right', 'plain', 'right', 'right', 'plain', 'right', 'right']);
  });

  it('a column with any word in its body stays left, and a marker the author wrote is kept', async () => {
    const markup = await render(MIXED);
    expect(markup).toMatch(/<th style="text-align:center">B<\/th>/);
    expect(cells(markup)).toEqual(['plain', 'plain', 'plain', 'plain', 'plain', 'plain']);
  });

  it('the first column is the label column and stays left even when it holds numbers', async () => {
    expect(cells(await render(RANK))).toEqual(['plain', 'right', 'plain', 'right']);
  });

  // #226 (round 3): the reference sets tabular-nums on the table, so th and td both compute it; a td-only rule left th `normal`.
  it('the table sets figures tabular, so th and td inherit it', async () => {
    expect(rules(await generatedCss(PROSE), 'table')).toMatch(/tabular-nums|font-variant-numeric/);
  });
});
