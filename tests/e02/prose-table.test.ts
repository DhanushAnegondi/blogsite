import { describe, expect, it } from 'vitest';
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
