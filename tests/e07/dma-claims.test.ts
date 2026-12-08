import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readCollection } from '../../src/content/index';

// Polish 3 W3 (issues 247, 249, 257): the atlas article names the Instagram case for its dimensions, shows SQL steps that
// fit the article column, and opens three sections with a one-sentence stance.
const entry = readCollection('writing', path.resolve(__dirname, '../../content')).find((e) => e.slug === 'data-modeling-atlas')!;
const data = entry.data as { facts: { id: string; text: string; quote: string }[]; sources: { id: string; repo: string; ref: string }[] };
const body = entry.body;
const fenceRe = /^```(\w+)([^\n]*)\n([\s\S]*?)\n```$/gm;
const prose = body.replace(fenceRe, '');
const paragraphs = prose.split(/\r?\n\s*\r?\n/).map((p) => p.trim()).filter(Boolean);
const sentences = (text: string) => text.split(/(?<=[.?!])\s+(?=[A-Z`<])/);
const section = (heading: RegExp) => {
  const lines = prose.split(/\r?\n/);
  const rest = lines.slice(lines.findIndex((l) => /^## /.test(l) && heading.test(l)) + 1);
  const end = rest.findIndex((l) => /^## /.test(l));
  return rest.slice(0, end < 0 ? undefined : end).join('\n').split(/\r?\n\s*\r?\n/).map((p) => p.trim()).filter(Boolean);
};
const factQuotes = (needle: string) => data.facts.filter((f) => f.quote.includes(needle));

describe('data-modeling-atlas claims', () => {
  it('#247 every mention of the user dimension sits in a paragraph that names the Instagram case', () => {
    const hits = paragraphs.filter((p) => /user dimension/i.test(p));
    expect(hits.length).toBeGreaterThanOrEqual(3);
    for (const p of hits) expect(p, p.slice(0, 50)).toMatch(/Instagram/);
    expect(section(/^## The ad dimension/)[0]).toMatch(/Instagram/);
    expect(factQuotes('(v1: Instagram)')).not.toHaveLength(0);
    expect(factQuotes('| `dim_user` | one row per user per version')).not.toHaveLength(0);
    expect(factQuotes('| `dim_ad` | one row per ad')).not.toHaveLength(0);
  });

  // The pinned file, when the fetch cache is present (author time; CI has none).
  const fences = [...body.matchAll(fenceRe)].map((m) => {
    const src = /source="([^":]+):([^"#]+)#L(\d+)-L(\d+)"/.exec(m[2])!;
    return { id: src[1], file: src[2], a: Number(src[3]), b: Number(src[4]), code: m[3] };
  });
  const cached = (f: { id: string; file: string }) => {
    const s = data.sources.find((x) => x.id === f.id)!;
    return path.resolve(__dirname, '../provenance/out', s.repo, s.ref, f.file);
  };
  // shortcut: 48 characters is the column at 1280 (479px of code box at 9.9px a character, measured from the 138-character
  // line that scrolled to 1398px in issue 249); a different code font or column width needs this number measured again.
  const FIT = 48;

  it('#249 every SQL step fits the article column and starts at a clause', () => {
    expect(fences.length).toBeGreaterThanOrEqual(3);
    for (const f of fences) {
      const lines = f.code.split('\n');
      expect(lines.length, `${f.file}#L${f.a}`).toBeLessThanOrEqual(25);
      expect(lines[0], `${f.file}#L${f.a}`).toMatch(/^(create|select|from|with|where)\b/);
      expect(Math.max(...lines.map((l) => l.length)), `${f.file}#L${f.a}`).toBeLessThanOrEqual(FIT);
    }
  });

  it.skipIf(!fences.every((f) => existsSync(cached(f))))('#249 every SQL step equals its pinned lines byte for byte', () => {
    for (const f of fences) {
      const pinned = readFileSync(cached(f), 'utf8').split(/\r?\n/).slice(f.a - 1, f.b).join('\n');
      expect(f.code, `${f.file}#L${f.a}-L${f.b}`).toBe(pinned);
    }
  });

  it('#257 three sections open with a one-sentence stance, then the detail', () => {
    for (const h of [/^## One real product/, /^## A changed dimension/, /^## The ad dimension/]) {
      const [first, second] = section(h);
      expect(sentences(first), String(h)).toHaveLength(1);
      expect(second, String(h)).toBeDefined();
    }
  });

  it('#288 the Fact step sentence names the booking columns that sit between reservation_id and the milestone times', () => {
    const fact = fences.find((f) => /fct_reservation/.test(f.file))!;
    const cols = fact.code.split('\n').slice(1).map((l) => l.trim().replace(/,$/, ''));
    const between = cols.slice(cols.indexOf('reservation_id') + 1, cols.findIndex((c) => /_at$/.test(c)));
    expect(between.length, 'the pinned step has columns before the first time').toBeGreaterThan(0);
    const sentence = sentences(paragraphs.find((p) => /the Fact step is/.test(p))!).find((s) => /the Fact step is/.test(s))!;
    expect(sentence).toMatch(/`reservation_id` first, then [^.]*booking columns[^.]*, then the milestone times/);
  });

  it('#289 the dim_user sentence says what dim_user has: a plain-English grain', () => {
    const p = paragraphs.find((q) => /`dim_user`/.test(q) && /plain-English grain/.test(q))!;
    expect(p).not.toMatch(/has one too/);
    expect(p).toMatch(/`dim_user`, has a plain-English grain too, and it reads/);
  });
});
