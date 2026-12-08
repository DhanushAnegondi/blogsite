import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readCollection } from '../../src/content/index';

// Polish 3 W2 (issues 243, 252-255, 244, 258, 259; E08 99 needs an Inspect block): the streaming article keeps each
// number with the condition its ticket gives it, and every code step is a whole function the reader can see the file of.
const entry = readCollection('writing', path.resolve(__dirname, '../../content')).find((e) => e.slug === 'coinbase-streaming-platform')!;
const data = entry.data as { facts: { id: string; text: string; quote: string }[]; sources: { id: string; repo: string; ref: string }[] };
const body = entry.body;
const paragraphs = body.split(/\r?\n\s*\r?\n/).map((p) => p.trim());
const sentences = (text: string) => text.split(/(?<=[.?!])\s+(?=[A-Z`])/);
const paragraphWith = (needle: string) => paragraphs.filter((p) => p.includes(needle));
const section = (heading: RegExp) => {
  const lines = body.split(/\r?\n/);
  const start = lines.findIndex((l) => /^## /.test(l) && heading.test(l));
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((l) => /^## /.test(l));
  return rest.slice(0, end < 0 ? undefined : end).join('\n');
};
const factQuotes = (needle: string) => data.facts.filter((f) => f.quote.includes(needle));

describe('coinbase-streaming-platform claims', () => {
  it('#243 the analyst score names its metric, the 21 of 32 recorded and the rules-only row', () => {
    const s = section(/^## The analyst can look/);
    expect(s).toMatch(/right root cause is ranked first/);
    expect(s).toMatch(/21 of the 32/);
    expect(s).toMatch(/never tried/);
    expect(s).toMatch(/rules table[^.]*32\/32/);
    expect(s).not.toMatch(/21\/21 citations were valid/);
    expect(factQuotes('21 of 32 recorded')).not.toHaveLength(0);
    expect(factQuotes('the other ten were never tried')).not.toHaveLength(0);
    expect(factQuotes('| b rules table, no model | 32/32')).not.toHaveLength(0);
  });

  it('#252 the 0.103 s disorder keeps its limit: reconnect snapshots reached 64.9 s', () => {
    const [p] = paragraphWith('0.103 s');
    expect(p).toMatch(/64\.9 s/);
    expect(p).toMatch(/reconnect snapshots/);
    expect(factQuotes('with reconnect snapshots max 64.9 s')).not.toHaveLength(0);
  });

  it('#99 the article holds an Inspect block, two Concepts and two h2 sections', () => {
    expect(body.match(/<Inspect\b/g)?.length ?? 0).toBeGreaterThanOrEqual(1);
    expect(body.match(/<Concept id=/g)?.length ?? 0).toBeGreaterThanOrEqual(2);
    expect(body.match(/^## /gm)?.length ?? 0).toBeGreaterThanOrEqual(2);
  });

  it('#253 816 bars from 68,438 trades is the final catch-up, not the kill test', () => {
    const [p] = paragraphWith('68,438');
    expect(sentences(p).find((x) => x.includes('68,438'))).toMatch(/final catch-up/);
    expect(paragraphs.flatMap(sentences).filter((x) => /kill/.test(x) && /68,438/.test(x))).toEqual([]); // one sentence must not join them
    expect(body).not.toMatch(/kill test came next/);
    expect(factQuotes('gold **816 bars, 68,438 trades, 0 lost**')).not.toHaveLength(0);
  });

  it('#254 the backfilled days are labelled simulated', () => {
    const [p] = paragraphWith('2,632,316');
    expect(p).toMatch(/simulated days/);
    expect(factQuotes('Three simulated days')).not.toHaveLength(0);
  });

  it('#255 the 960-file figure is the old lake, the unchanged 87,989 rows are the Delta compaction', () => {
    const s = section(/^## Compaction made/);
    const old = sentences(s).find((x) => x.includes('960'))!;
    expect(old).toMatch(/old Parquet lake/);
    expect(old).not.toMatch(/unchanged|87,989|5 active/);
    const delta = sentences(s).find((x) => x.includes('87,989'))!;
    expect(delta).toMatch(/55/);
    expect(delta).toMatch(/unchanged/);
    expect(factQuotes('rows unchanged (87,989; 961)')).not.toHaveLength(0);
    expect(data.facts.find((f) => f.id === 'rows-unchanged')).toBeUndefined();
  });

  // The pinned file, when the fetch cache is present (author time; CI has none).
  const fences = [...body.matchAll(/^```(\w+)([^\n]*)\n([\s\S]*?)\n```$/gm)].map((m) => {
    const src = /source="([^":]+):([^"#]+)#L(\d+)-L(\d+)"/.exec(m[2])!;
    return { id: src[1], file: src[2], a: Number(src[3]), b: Number(src[4]), code: m[3], at: m.index! };
  });
  const cached = (f: { id: string; file: string }) => {
    const s = data.sources.find((x) => x.id === f.id)!;
    return path.resolve(__dirname, '../provenance/out', s.repo, s.ref, f.file);
  };

  it('#244 every code step is a whole function at its own indent, at most 25 lines', () => {
    expect(fences.length).toBeGreaterThanOrEqual(3);
    for (const f of fences) {
      const lines = f.code.split('\n');
      expect(lines.length, `${f.file}#L${f.a}`).toBeLessThanOrEqual(25);
      expect(lines[0], `${f.file}#L${f.a}`).toMatch(/^ {0,4}(def|class) /);
      expect(lines.at(-1), `${f.file}#L${f.a}`).not.toMatch(/^\s*(continue|break)\b/);
      expect(Math.max(...lines.map((l) => l.length)), `${f.file}#L${f.a}`).toBeLessThanOrEqual(100);
    }
  });

  // Measured at 1280: the code box shows 484px of text at 10px a column, so a line wider than 48 columns scrolls sideways.
  // Every step is held to it: the box takes the width of the step that is open (issues 244, 284, 294).
  it('#244 every code step fits the code box at 1280 and 1440: at most 48 columns including the indent', () => {
    expect(fences.length).toBeGreaterThanOrEqual(3);
    for (const f of fences) expect(Math.max(...f.code.split('\n').map((l) => l.length)), `${f.file}#L${f.a}`).toBeLessThanOrEqual(48);
  });

  // A range whose pinned lines are wider than 48 columns is re-wrapped: only line breaks, indents and the brackets Python needs to
  // wrap move, and every other token stays in order. A range that already fits is the file's own bytes.
  const squash = (text: string) => text.replace(/[\s()]+/g, '');
  it.skipIf(!fences.every((f) => existsSync(cached(f))))('#244 every code step keeps its pinned lines in order, byte for byte when they fit', () => {
    for (const f of fences) {
      const pinned = readFileSync(cached(f), 'utf8').split(/\r?\n/).slice(f.a - 1, f.b);
      expect(squash(f.code), `${f.file}#L${f.a}-L${f.b}`).toBe(squash(pinned.join('\n')));
      if (Math.max(...pinned.map((l) => l.length)) <= 48) expect(f.code, `${f.file}#L${f.a}-L${f.b}`).toBe(pinned.join('\n'));
    }
  });

  it('#258 the prose names the repo file of every code step before the code', () => {
    for (const f of fences) expect(body.slice(0, f.at), f.file).toContain(`\`${f.file}\``);
    const producer = fences.filter((f) => f.file.includes('producer'));
    expect(producer.length).toBeGreaterThanOrEqual(1);
    for (const f of producer) {
      const fn = /^\s*def (\w+)/.exec(f.code)![1];
      const sentence = sentences(body.slice(0, f.at)).find((x) => x.includes(`\`${f.file}\``))!;
      expect(sentence, `${f.file}#L${f.a}: the sentence naming the file also names ${fn}`).toContain(`\`${fn}\``);
    }
  });

  it('#259 the analyst section opens with plain claims, no stacked verb lists', () => {
    const [first, second] = section(/^## The analyst can look/).split(/\r?\n\s*\r?\n/).map((p) => p.trim()).filter(Boolean);
    for (const sentence of [...sentences(first), ...sentences(second)]) expect(sentence.match(/,/g)?.length ?? 0, sentence).toBeLessThanOrEqual(1);
  });
});
