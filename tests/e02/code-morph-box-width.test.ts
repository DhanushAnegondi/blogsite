import { readFileSync } from 'node:fs';
import path from 'node:path';
import { compile } from '@tailwindcss/node';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CodeMorph } from '../../src/components/code-morph/code-morph';
import type { CodeMorphStep } from '../../src/content/mdx/remark-code-morph';

// Issue 244 (also 284, 294): the steps share one grid cell, so a hidden step used to give the scroll box its own width and
// the box scrolled into blank space at 1440 and 1280. A hidden step (aria-hidden="true", set by the server and by tabs.tsx)
// must take no inline size and clip its overflow; the tallest step still holds the height.
const step = (label: string, code: string): CodeMorphStep => ({
  label,
  lang: 'python',
  source: { id: 'demo', path: 'src/file.py' },
  code,
  lines: code.split('\n').map((v) => [{ v, r: 'plain' as const }]),
});
const steps = [step('Short', 'def a():\n    pass'), step('Wide', `def b():\n    return "${'x'.repeat(90)}"`), step('Third', 'def c():\n    pass')];
const html = renderToStaticMarkup(createElement(CodeMorph, { steps }));
const panels = [...html.matchAll(/<code\b([^>]*)>/g)].map((m) => m[1]);
const classOf = (attrs: string) => /class="([^"]*)"/.exec(attrs)![1].split(/\s+/);

describe('code morph: hidden steps leave the scroll box alone (issue 244)', () => {
  it('server-renders one panel per step; only the first is not aria-hidden', () => {
    expect(panels).toHaveLength(3);
    expect(panels.map((p) => /aria-hidden="true"/.test(p))).toEqual([false, true, true]);
  });

  it('every panel carries the collapse rules under the aria-hidden variant, none unconditionally', () => {
    for (const p of panels) {
      const c = classOf(p);
      expect(c).toContain('aria-hidden:w-0');
      expect(c).toContain('aria-hidden:overflow-hidden');
      expect(c).not.toContain('w-0');
      expect(c).not.toContain('overflow-hidden');
    }
  });

  it('the app stylesheet turns those classes into width 0 and overflow hidden on [aria-hidden="true"] only', async () => {
    const file = path.resolve(__dirname, '../../app/globals.css');
    const compiled = await compile(readFileSync(file, 'utf8'), { base: path.dirname(file), onDependency() {} });
    const css = compiled.build(classOf(panels[1]));
    expect(css).toMatch(/\.aria-hidden[\\]:w-0\[aria-hidden="true"\]\s*\{\s*width:\s*0(px)?;/);
    expect(css).toMatch(/\.aria-hidden[\\]:overflow-hidden\[aria-hidden="true"\]\s*\{\s*overflow:\s*hidden;/);
  });

  it('the panels still share one grid cell, so the tallest step holds the height', () => {
    for (const p of panels) expect(classOf(p)).toContain('[grid-area:1/1]');
  });
});
