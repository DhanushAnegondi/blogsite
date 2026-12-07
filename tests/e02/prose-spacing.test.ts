import { describe, expect, it } from 'vitest';
import { PROSE } from '../../src/components/prose';
import { generatedCss } from './tailwind-css';

// #194: a table or rule between paragraphs has no air after the PROSE move (#190).
describe('PROSE block spacing (#194)', () => {
  // The sourcetms `>*+*` flow is 24px; a table or rule has no margin of its own (preflight), so PROSE must give it.
  it.each(['table', 'hr'])('a %s gets 24px of margin above and below', async (tag) => {
    const css = await generatedCss(PROSE);
    const rules = [...css.matchAll(/([^{}]+)\{([^}]*)\}/g)].filter(([, selector]) => new RegExp(`\b${tag}\b`).test(selector));
    expect(rules.some(([, , body]) => /margin-block:\s*calc\(var\(--spacing\)\s*\*\s*6\)/.test(body))).toBe(true);
  });
});
