// #36 QSL receipt stub and no-signal variants, plus #169 (cut at a word) and #170 (pen ink). Browser checks are in tests/e2e/e05-qsl.sh.
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import QslCard from '../../src/components/art/qsl/qsl-card';
import { endCardLayout } from '../../src/components/art/qsl/end-card-art';
import { FOLD_MAX, foldPath } from '../../src/components/art/qsl/fold-path';
import { NARROW_BELOW, RECEIPT_NARROW, receiptCaption, receiptHoles, receiptLabel, receiptLayout } from '../../src/components/art/qsl/receipt';
import { noSignalCaption, noSignalLabel, noSignalLayout } from '../../src/components/art/qsl/no-signal';
import { DIE_CUT_FILL, PEN_STROKE, PRINT_FILL, RULE_STROKE, STOCKS } from '../../src/components/art/qsl/stock';

const RECEIPT = { date: '2026-12-05', rcvd: '2026-12-05 17:42', words: 38, images: 1 } as const;
const NOSIG = { path: '/writing/atlas?x=1', sticker: '/stickers/hello-280@2x.webp' } as const;
const receipt = (over: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(QslCard, { variant: 'receipt', ...RECEIPT, ...over } as never));
const noSignal = (over: Record<string, unknown> = {}) => renderToStaticMarkup(createElement(QslCard, { variant: 'no-signal', ...NOSIG, ...over } as never));
const attr = (markup: string, name: string) => [...markup.matchAll(new RegExp(`${name}="([^"]*)"`, 'g'))].map((m) => m[1]);
const text = (markup: string) => markup.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const caption = (markup: string) => text(markup.match(/<figcaption[^>]*>(.*?)<\/figcaption>/s)?.[1] ?? '');
const count = (markup: string, part: string) => attr(markup, 'data-qsl').filter((p) => p === part).length;
// The receipt draws its card twice (a wide and a tall drawing, #172); the part counts below are per drawing.
const drawings = (markup: string) => markup.match(/<svg\b[\s\S]*?<\/svg>/g) ?? [];
const wide = (markup: string) => drawings(markup)[0];

describe('qsl', () => {
  it('fold path upper-cases and folds', () => {
    expect(foldPath('/writing/atlas?x=1')).toBe('/WRITING/ATLAS\u00b7X\u00b71');
    expect(foldPath('/a_b-c.d:e')).toBe('/A_B-C.D:E');
    expect(foldPath('/caf\u00e9 \u4e2d#x')).toBe('/CAF\u00b7\u00b7\u00b7\u00b7X');
    expect(foldPath('/\ud83d\ude00')).toBe('/\u00b7');
    expect(foldPath('')).toBe('');
  });

  it('fold path truncates in the middle', () => {
    const long = `/${'a'.repeat(69)}`;
    expect(long).toHaveLength(70);
    const folded = foldPath(long);
    expect(FOLD_MAX).toBe(40);
    expect(folded).toHaveLength(40);
    expect(folded).toBe(`/${'A'.repeat(19)}\u00b7${'A'.repeat(19)}`);
    const exact = `/${'b'.repeat(39)}`;
    expect(foldPath(exact)).toBe(exact.toUpperCase());
    expect(foldPath(`${exact}c`)).toHaveLength(40);
    expect(foldPath(`/${'x/y'.repeat(30)}z`).startsWith('/X/Y')).toBe(true);
    expect(foldPath(`/${'x/y'.repeat(30)}z`).endsWith('Z')).toBe(true);
  });

  it('receipt states', () => {
    const filled = receiptLayout(RECEIPT);
    expect(filled.callSign.text).toBe('SUG 1205');
    expect(filled.rows.map((r) => [r.key, r.value?.text])).toEqual([
      ['rcvd', '2026-12-05 17:42'],
      ['words', '38'],
      ['images', '1'],
    ]);
    expect(filled.logged.marked).toBe(true);
    expect(receiptLabel(RECEIPT)).toContain('Rcvd 2026-12-05 17:42, Words 38, Images 1');
    expect(receiptCaption(RECEIPT)).toContain('Rcvd 2026-12-05 17:42');
    expect(receiptCaption(RECEIPT)).toContain('Words 38');
    expect(receiptCaption(RECEIPT)).toContain('Images 1');

    const empty = receiptLayout({ date: '2026-12-05' });
    expect(empty.rows.map((r) => r.value)).toEqual([undefined, undefined, undefined]);
    expect(empty.logged.marked).toBe(false);
    expect(receiptCaption({ date: '2026-12-05' })).not.toContain('NOT LOGGED');

    const failed = receiptLayout({ ...RECEIPT, failed: true });
    expect(failed.rows.map((r) => [r.key, r.value?.text])).toEqual([
      ['rcvd', 'NOT LOGGED'],
      ['words', undefined],
      ['images', undefined],
    ]);
    expect(failed.logged.marked).toBe(false);
    expect(receiptLabel({ ...RECEIPT, failed: true })).toContain('NOT LOGGED');
    expect(receiptCaption({ ...RECEIPT, failed: true })).toContain('NOT LOGGED');
    expect(receiptCaption({ ...RECEIPT, failed: true })).not.toContain('38');
  });

  it('receipt with no data draws every blank in the same frame and no pen', () => {
    const markup = wide(receipt({ rcvd: undefined, words: undefined, images: undefined }));
    expect(count(markup, 'label')).toBe(4);
    expect(count(markup, 'rule')).toBe(3);
    expect(count(markup, 'box')).toBe(1);
    expect(count(markup, 'pen')).toBe(0);
    expect(count(markup, 'mark')).toBe(0);
    expect(count(markup, 'call-sign')).toBe(1);
    expect(markup).toContain(STOCKS.pink.fill);
  });

  it('receipt stub is half height with a perforated left edge, 3.08 to 1', () => {
    const l = receiptLayout(RECEIPT);
    expect(l.width / l.height).toBeCloseTo(3.08, 2);
    expect(l.holes.length).toBeGreaterThanOrEqual(8);
    for (const h of l.holes) {
      expect(h.cx).toBeLessThan(30);
      expect(h.cy - h.r).toBeGreaterThan(6);
      expect(h.cy + h.r).toBeLessThan(l.height - 6);
    }
    const markup = receipt();
    expect(markup).toContain('fill-rule="evenodd"');
    expect(markup).toContain('viewBox="0 0 616 200"');
    const parts = [l.callSign, l.credit, ...l.rows.flatMap((r) => [r.label, r.value]), l.logged.label].filter((p) => p !== undefined);
    for (const p of parts) {
      expect(p.x).toBeGreaterThan(30);
      expect(p.x + p.width).toBeLessThanOrEqual(l.rightLimit + 0.01);
    }
    for (const r of l.rows) expect(r.rule.x2).toBeLessThanOrEqual(l.rightLimit);
  });

  it('receipt tall layout keeps every printed label at 9px or more at the narrowest card, 288px (#172)', () => {
    const W = RECEIPT_NARROW.width;
    const px = (units: number, card: number) => (units * card) / W;
    for (const data of [{ date: '2026-12-05' }, RECEIPT, { ...RECEIPT, failed: true }, { ...RECEIPT, sticker: '/stickers/nice-280@2x.webp' }]) {
      const l = receiptLayout(data, true);
      expect([l.width, l.height]).toEqual([RECEIPT_NARROW.width, RECEIPT_NARROW.height]);
      const labels = [...l.rows.map((r) => r.label), l.logged.label];
      expect(labels.map((p) => p.text)).toEqual(['RCVD', 'WORDS', 'IMAGES', 'LOGGED TO SUGGESTIONS.MD']);
      for (const p of labels) expect(px(p.inkHeight, 288), p.text).toBeGreaterThanOrEqual(9);
      // the pen values read at or above 9px too, and none is cut short
      const shown = receiptLayout(data, true).rows.flatMap((r) => (r.value ? [r.value] : []));
      for (const v of shown) expect(px(v.inkHeight, 288), v.text).toBeGreaterThanOrEqual(9);
      expect(shown.map((v) => v.text)).toEqual(receiptLayout(data).rows.flatMap((r) => (r.value ? [r.value.text] : [])));
      // blanks stacked: one baseline per row, top to bottom, rules lined up and inside the card
      const ys = l.rows.map((r) => r.label.y);
      expect(ys).toEqual([...ys].sort((a, b) => a - b));
      expect(new Set(ys).size).toBe(3);
      expect(new Set(l.rows.map((r) => r.rule.x1)).size).toBe(1);
      for (const r of l.rows) expect(r.rule.x2).toBeLessThanOrEqual(l.rightLimit);
      const parts = [l.callSign, l.credit, ...labels, ...shown];
      for (const p of parts) {
        expect(p.x).toBeGreaterThan(30);
        expect(p.x + p.width, p.text).toBeLessThanOrEqual(l.rightLimit + 0.01);
        expect(p.y, p.text).toBeLessThan(l.height - 6);
      }
      expect(l.credit.text).toBe('STATION COPY KEPT \u00b7 PRINTED IN-HOUSE');
      // the box sits on its label's line, the call sign stays the biggest lettering and clear of the sticker
      expect(l.logged.box.y + l.logged.box.size).toBeGreaterThan(l.logged.label.y - 6);
      expect(l.callSign.inkHeight).toBeGreaterThan(Math.max(...labels.map((p) => p.inkHeight)));
      if (l.sticker) expect(l.callSign.x + l.callSign.width).toBeLessThan(l.sticker.x);
      for (const h of l.holes) expect(h.cy + h.r).toBeLessThan(l.height - 6);
      expect(l.holes).toEqual(receiptHoles(l.height));
    }
  });

  it('receipt wide layout is unchanged, and its labels fall under 9px only below the switch width (#172)', () => {
    const l = receiptLayout(RECEIPT);
    expect([l.width, l.height]).toEqual([616, 200]);
    expect(receiptHoles()).toHaveLength(14);
    const ink = l.rows[0].label.inkHeight;
    expect((ink * NARROW_BELOW) / l.width, 'wide labels at the switch width').toBeGreaterThanOrEqual(9);
    expect((ink * (NARROW_BELOW - 1)) / l.width, 'one px narrower is the tall layout').toBeLessThan(9.01);
  });

  it('receipt draws both layouts and the container query switches at NARROW_BELOW (#172)', () => {
    const markup = receipt();
    const [a, b] = drawings(markup);
    expect(drawings(markup)).toHaveLength(2);
    expect(a).toContain('viewBox="0 0 616 200"');
    expect(b).toContain(`viewBox="0 0 ${RECEIPT_NARROW.width} ${RECEIPT_NARROW.height}"`);
    expect(markup).toMatch(/<figure[^>]*class="[^"]*\s@container(?:\s|")/);
    expect(a).toMatch(new RegExp(`class="block [^"]*@max-\\[${NARROW_BELOW}px\\]:hidden"`));
    expect(b).toMatch(new RegExp(`class="hidden [^"]*@max-\\[${NARROW_BELOW}px\\]:block"`));
    // same label on both, so whichever is shown reads the same to a screen reader
    expect(attr(a, 'aria-label')).toEqual(attr(b, 'aria-label'));
    // the other variants stay single-drawing, not containers
    expect(drawings(noSignal())).toHaveLength(1);
    expect(noSignal()).not.toContain('@container');
  });

  it('receipt pen values fade in over 150ms and only when filled', () => {
    const filled = wide(receipt());
    expect(count(filled, 'pen')).toBe(3);
    expect(count(filled, 'mark')).toBe(1);
    const fading = [...filled.matchAll(/<(?:path|g)[^>]*class="[^"]*qsl-fade[^"]*"/g)].length;
    expect(fading).toBeGreaterThanOrEqual(4);
    expect(receipt({ rcvd: undefined })).not.toContain('qsl-fade');
    for (const d of drawings(receipt())) expect(count(d, 'pen')).toBe(3);
    const css = readFileSync('app/globals.css', 'utf8');
    expect(css).toMatch(/@keyframes qsl-fade/);
    expect(css).toMatch(/\.qsl-fade\s*\{[^}]*animation:[^;}]*150ms/);
    expect(css).toMatch(/prefers-reduced-motion:\s*reduce\)\s*\{[^}]*\.qsl-fade\s*\{[^}]*animation:\s*none/s);
  });

  it('receipt sticker reaction is optional and stuck over the top-right corner', () => {
    expect(receipt()).not.toContain('<image');
    const l = receiptLayout({ ...RECEIPT, sticker: '/stickers/nice-280@2x.webp' });
    expect(l.sticker!.x + l.sticker!.size).toBeGreaterThan(l.width - 6);
    expect(l.sticker!.y).toBeLessThan(l.sticker!.size / 2);
    expect(receipt({ sticker: '/stickers/nice-280@2x.webp' })).toContain('href="/stickers/nice-280@2x.webp"');
  });

  it('receipt names the field when the input cannot be right', () => {
    expect(() => receipt({ date: '2026-02-30' })).toThrow(/date.*2026-02-30/);
    expect(() => receipt({ rcvd: '5 Dec' })).toThrow(/rcvd/);
    expect(() => receipt({ words: -1 })).toThrow(/words/);
    expect(() => receipt({ images: 1.5 })).toThrow(/images/);
    expect(() => receipt({ stock: 'blue' })).toThrow(/stock/);
  });

  it('no signal card prints the folded path in Remarks and 404 and 0 in the report', () => {
    const l = noSignalLayout(NOSIG);
    expect(l.callSign.text).toBe('NO SIGNAL');
    const by = Object.fromEntries(l.rows.map((r) => [r.key, r.value?.text]));
    expect(by).toEqual({ conf: undefined, ch: '404', sig: '0', remarks: '/WRITING/ATLAS\u00b7X\u00b71', qslby: undefined });
    expect(l.rows.find((r) => r.key === 'remarks')!.value!.text).toBe(foldPath(NOSIG.path));
    expect(l.ticks).toHaveLength(9);
    expect(l.ticks.every((t) => !t.marked)).toBe(true);
    expect(l.sticker.size).toBeCloseTo((160 * 616) / 560, 0);
    expect(l.signOff.text).toBe('73');
  });

  it('no signal label and caption', () => {
    const markup = noSignal();
    expect(markup).toMatch(/<svg[^>]*role="img"/);
    const label = attr(markup, 'aria-label')[0];
    expect(label).toBe(noSignalLabel(NOSIG));
    expect(label).toContain('No signal');
    expect(label).toContain('Ch 404');
    expect(label).toContain('Ur Sig 0');
    expect(label).toContain('/WRITING/ATLAS\u00b7X\u00b71');
    expect(caption(markup)).toBe(noSignalCaption(NOSIG));
    expect(caption(markup)).toContain('/writing/atlas?x=1');
    expect(markup).toContain(STOCKS.lilac.fill);
    expect(noSignalCaption({ ...NOSIG, path: '/a<b>&"c' })).toContain('/a<b>&"c');
    expect(noSignal({ path: '/a<b>&"c' })).not.toContain('<b>');
    const long = `/${'segment/'.repeat(10)}end`;
    expect(noSignalCaption({ ...NOSIG, path: long })).toContain(long);
    expect(foldPath(long)).toHaveLength(40);
  });

  it('no signal pen value for a 40 character path stays on its rule', () => {
    const l = noSignalLayout({ ...NOSIG, path: `/${'segment/'.repeat(10)}end` });
    const r = l.rows.find((row) => row.key === 'remarks')!;
    expect(r.value!.x + r.value!.width).toBeLessThanOrEqual(r.rule.x2);
    for (const row of l.rows) {
      expect(row.rule.x2).toBeLessThanOrEqual(l.rightLimit);
      expect(row.label.x).toBeGreaterThanOrEqual(l.margin);
    }
  });

  it('both variants use only ink pen cream and their one stock, no hex, no text node', () => {
    for (const [markup, stock] of [
      [receipt(), 'pink'],
      [noSignal(), 'lilac'],
    ] as const) {
      const classes = new Set(attr(markup, 'class').flatMap((c) => c.split(/\s+/)).filter((c) => /^(fill|stroke)-/.test(c)));
      const allowed = new Set([PRINT_FILL, PEN_STROKE, RULE_STROKE, DIE_CUT_FILL, STOCKS[stock].fill, 'fill-none', 'stroke-none']);
      expect([...classes].filter((c) => !allowed.has(c)), stock).toEqual([]);
      expect(markup).not.toMatch(/#[0-9a-f]{3,8}\b|rgb\(|hsl\(|style=/i);
      expect(markup).not.toContain('<text');
      expect(markup).not.toMatch(/stamp/i);
      expect(markup).toContain('data-qsl="credit"');
      expect(markup).toContain('data-qsl="call-sign"');
    }
  });

  it('variants add nothing heavy to the shell', () => {
    for (const f of readdirSync('src/components/art/qsl')) {
      const src = readFileSync(`src/components/art/qsl/${f}`, 'utf8');
      expect(src, f).not.toMatch(/motion\/react|framer-motion|gsap|['"]use client['"]/);
    }
  });

  it('a long handle or remark is cut at a word, never mid-word (#169)', () => {
    const END = { callLetters: 'STP', member: 11, of: 12, date: '2026-10-02', minutes: 14, sticker: '/stickers/move-it-280@2x.webp' };
    const handle = 'Streaming platform from first principles';
    const remarks = 'Next: exactly-once is a promise about state, not delivery';
    const l = endCardLayout({ ...END, handle, remarks });
    for (const [placed, source] of [
      [l.handle!, handle],
      [l.rows.find((r) => r.key === 'remarks')!.value!, remarks],
    ] as const) {
      expect(placed.text.endsWith('\u00b7'), source).toBe(true);
      const kept = placed.text.slice(0, -1);
      expect(source.toUpperCase().startsWith(kept), source).toBe(true);
      expect(source.toUpperCase()[kept.length], source).toBe(' ');
    }
  });

  it('pen ink is a second ink: a clear hue off the print ink, 5.5 to 1 on every stock (#170)', () => {
    const css = readFileSync('app/globals.css', 'utf8');
    const token = (name: string) => css.match(new RegExp(`--color-object-${name}:\\s*(#[0-9a-fA-F]{6})`))![1];
    const rgb = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const lum = (h: string) => {
      const [r, g, b] = rgb(h).map((v) => v / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const contrast = (a: string, b: string) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
    const pen = token('pen');
    const [pr, pg, pb] = rgb(pen);
    expect(pb - Math.max(pr, pg), 'pen is blue: its blue channel leads by 100').toBeGreaterThanOrEqual(100);
    const [ir, ig, ib] = rgb(token('ink'));
    expect(Math.max(ir, ig, ib) - Math.min(ir, ig, ib), 'ink stays neutral').toBeLessThan(10);
    for (const name of Object.keys(STOCKS)) expect(contrast(pen, token(name)), name).toBeGreaterThanOrEqual(5.5);
    expect(contrast(pen, token('cream'))).toBeGreaterThanOrEqual(5.5);
  });
});
