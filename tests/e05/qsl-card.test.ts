// #35 QSL card frame and article end variant. Browser checks (reduced motion, 288px, caption gap) are in tests/e2e/e05-qsl.sh.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import QslCard, { endCaption, endLabel } from '../../src/components/art/qsl/qsl-card';
import { endCardLayout } from '../../src/components/art/qsl/end-card-art';
import { generatedCss } from '../e02/tailwind-css';
import { DIE_CUT_FILL, PEN_STROKE, PRINT_FILL, RULE_STROKE, STOCKS } from '../../src/components/art/qsl/stock';

const END = { callLetters: 'SDE', member: 1, of: 3, date: '2026-12-05', minutes: 6, sticker: '/stickers/hello-280@2x.webp' } as const;
const html = (over: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(QslCard, { variant: 'end', ...END, ...over }));
const attr = (markup: string, name: string) => [...markup.matchAll(new RegExp(`${name}="([^"]*)"`, 'g'))].map((m) => m[1]);
const text = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
const FIELDS = ['SDE-1', 'Freq 2026.12.05', 'Ch 1 OF 3', 'Ur Sig 6 MIN'];

describe('qsl', () => {
  it('end variant label and caption', () => {
    const markup = html();
    expect(markup).toMatch(/<svg[^>]*role="img"/);
    const label = attr(markup, 'aria-label')[0];
    const caption = markup.match(/<figcaption[^>]*>(.*?)<\/figcaption>/s)?.[1] ?? '';
    for (const f of FIELDS) {
      expect(label, `label has ${f}`).toContain(f);
      expect(text(caption), `caption has ${f}`).toContain(f);
    }
    expect(endLabel(END)).toBe(label);
    expect(endCaption(END)).toBe(text(caption).trim());
  });

  it('caption sits 10.5px under the card, the reference figcaption margin (sourcetms.md:194, issue 236)', async () => {
    const classes = html().match(/<figcaption class="([^"]*)"/)?.[1] ?? '';
    expect(await generatedCss(classes)).toMatch(/margin-top:\s*10\.5px/);
  });

  it('colour set is ink pen cream stock', () => {
    const markup = html({ stock: 'lime' });
    const classes = new Set(attr(markup, 'class').flatMap((c) => c.split(/\s+/)).filter((c) => /^(fill|stroke)-/.test(c)));
    const allowed = new Set([PRINT_FILL, PEN_STROKE, RULE_STROKE, DIE_CUT_FILL, STOCKS.lime.fill, 'fill-none', 'stroke-none']);
    expect([...classes].filter((c) => !allowed.has(c))).toEqual([]);
    for (const c of [PRINT_FILL, PEN_STROKE, DIE_CUT_FILL, STOCKS.lime.fill]) expect(classes.has(c), c).toBe(true);
    expect(markup).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(|style=/i);
    for (const name of Object.keys(STOCKS)) if (name !== 'lime') expect(markup).not.toContain(STOCKS[name as keyof typeof STOCKS].fill);
  });

  it('call sign is the biggest type, 15 to 25 percent of the card height', () => {
    const l = endCardLayout(END);
    expect(l.callSign.inkHeight / l.height).toBeGreaterThanOrEqual(0.15);
    expect(l.callSign.inkHeight / l.height).toBeLessThanOrEqual(0.25);
    for (const row of l.rows) expect(row.label.inkHeight).toBeLessThan(l.callSign.inkHeight / 4);
    expect(l.handle).toBeUndefined();
    expect(endCardLayout({ ...END, handle: 'Streaming platform' }).handle?.inkHeight).toBeLessThan(l.callSign.inkHeight / 3);
  });

  it('ratio is 1.54 to 1 and every part stays inside the stock', () => {
    const l = endCardLayout({ ...END, callLetters: 'DMA', member: 12, of: 12, handle: 'Data modeling atlas', remarks: 'a very long next read title that cannot possibly fit on the rule' });
    expect(l.width / l.height).toBeCloseTo(1.54, 2);
    const parts = [l.callSign, l.handle, l.credit, ...l.rows.flatMap((r) => [r.label, r.value])].filter((p) => p !== undefined);
    for (const p of parts) {
      expect(p.x).toBeGreaterThanOrEqual(l.margin);
      expect(p.x + p.width).toBeLessThanOrEqual(l.rightLimit + 0.01);
    }
    for (const r of l.rows) {
      expect(r.rule.x1).toBeLessThan(r.rule.x2);
      expect(r.rule.x2).toBeLessThanOrEqual(l.rightLimit);
    }
  });

  it('draws report blanks as printed labels over pen values, one rule each', () => {
    const l = endCardLayout({ ...END, remarks: 'End of series', qslBy: 'Dhanush' });
    expect(l.rows.map((r) => r.key)).toEqual(['freq', 'ch', 'sig', 'remarks', 'qslby']);
    for (const r of l.rows) expect(r.value?.style, r.key).toBe('stroke');
    for (const r of l.rows) expect(r.label.style, r.key).toBe('fill');
    expect(l.rows.find((r) => r.key === 'freq')?.value?.text).toBe('2026.12.05');
    expect(l.rows.find((r) => r.key === 'sig')?.value?.text).toBe('6 MIN');
    expect(l.rows.find((r) => r.key === 'remarks')?.value?.text).toBe('END OF SERIES');
    expect(endCardLayout(END).rows.find((r) => r.key === 'remarks')?.value).toBeUndefined();
  });

  it('truncates a remark that cannot fit instead of overflowing the rule', () => {
    const l = endCardLayout({ ...END, remarks: 'x'.repeat(80) });
    const r = l.rows.find((row) => row.key === 'remarks')!;
    expect(r.value!.x + r.value!.width).toBeLessThanOrEqual(r.rule.x2);
    expect(r.value!.text.endsWith('\u00b7')).toBe(true);
  });

  it('shows one tick box per channel with the pen mark in the member box, up to 8', () => {
    const l = endCardLayout({ ...END, member: 2, of: 3 });
    expect(l.ticks).toHaveLength(3);
    expect(l.ticks!.map((t) => t.marked)).toEqual([false, true, false]);
    expect(endCardLayout({ ...END, member: 1, of: 8 }).ticks).toHaveLength(8);
    expect(endCardLayout({ ...END, member: 1, of: 9 }).ticks).toBeUndefined();
  });

  it('prints a credit line, the sticker by src and no stamp or text node', () => {
    const markup = html();
    expect(markup).toContain('data-qsl="credit"');
    expect(attr(markup, 'data-qsl').sort()).toEqual(
      ['box', 'box', 'box', 'call-sign', 'credit', 'die-cut', 'halftone', 'halftone', 'halftone', 'label', 'label', 'label', 'label', 'label', 'mark', 'pen', 'pen', 'pen', 'pen', 'rule', 'rule', 'rule', 'rule', 'rule', 'sign-off', 'sticker', 'stock'].sort(),
    );
    expect(markup).not.toMatch(/stamp/i);
    expect(markup).not.toContain('<text');
    expect(markup).toContain('href="/stickers/hello-280@2x.webp"');
    expect(markup).not.toMatch(/animate|transition|@keyframes/i);
  });

  it('folds the call sign and handle to capitals', () => {
    expect(endLabel({ ...END, callLetters: 'sde', handle: 'Streaming platform' })).toContain('SDE-1, Streaming platform');
    expect(endCardLayout({ ...END, callLetters: 'sde' }).callSign.text).toBe('SDE-1');
  });

  it('names the field when the input cannot be right', () => {
    expect(() => html({ date: '2026-02-30' })).toThrow(/date.*2026-02-30/);
    expect(() => html({ member: 4, of: 3 })).toThrow(/member/);
    expect(() => html({ of: 0 })).toThrow(/\bof\b/);
    expect(() => html({ minutes: 0 })).toThrow(/minutes/);
    expect(() => html({ callLetters: '' })).toThrow(/callLetters/);
    expect(() => html({ stock: 'blue' })).toThrow(/stock/);
  });
});
