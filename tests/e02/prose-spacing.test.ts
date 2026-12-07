import { describe, expect, it } from 'vitest';
import { PROSE } from '../../src/components/prose';
import { generatedCss } from './tailwind-css';

// #194: a table or rule between paragraphs has no air after the PROSE move (#190). Preflight gives both margin 0.
// Spacing steps of 4px (globals.css --spacing): 6 = 24px, the sourcetms `>*+*` flow; 5 / 12 = the hr's 20px / 48px.
const steps = (css: string, tag: string): number[] =>
  [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)]
    .filter(([, selector]) => selector.trim().endsWith(` ${tag}`))
    .flatMap(([, , body]) => [...body.matchAll(/margin-block:\s*calc\(var\(--spacing\)\s*\*\s*(\d+)\)/g)].map((m) => Number(m[1])));

describe('PROSE block spacing (#194)', () => {
  it('a table gets 24px of margin above and below', async () => {
    expect(steps(await generatedCss(PROSE), 'table')).toContain(6);
  });

  it('a rule gets the reference margin: 20px on a phone, 48px from 768 (sourcetms.md hr)', async () => {
    expect(steps(await generatedCss(PROSE), 'hr')).toEqual(expect.arrayContaining([5, 12]));
  });
});
