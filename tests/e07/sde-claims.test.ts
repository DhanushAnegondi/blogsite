import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { readCollection } from '../../src/content/index';

// Polish 3 W1 (issues 238, 250, 239): the SDE article states the design-review result and the backfill inputs once, as the pinned repo does.
const entry = readCollection('writing', path.resolve(__dirname, '../../content')).find((e) => e.slug === 'system-design-for-data-engineers')!;
const data = entry.data as { title: string; facts: { id: string; text: string }[] };
const body = entry.body;
const paragraphs = body.split(/\r?\n\s*\r?\n/).map((p) => p.trim());
const section = (heading: RegExp) => {
  const start = body.split(/\r?\n/).findIndex((l) => /^## /.test(l) && heading.test(l));
  const lines = body.split(/\r?\n/).slice(start + 1);
  const end = lines.findIndex((l) => /^## /.test(l));
  return lines.slice(0, end < 0 ? undefined : end).join('\n');
};
const fact = (id: string) => data.facts.find((f) => f.id === id)!.text;

describe('system-design-for-data-engineers claims', () => {
  it('title, lead, section and fact state one design-review claim', () => {
    const claim = /design review failed every batch from 10 to 37/;
    const lead = paragraphs.find((p) => p.length > 0)!;
    for (const [where, text] of [['title', data.title], ['lead', lead], ['section', section(/^## Reviews failed/)], ['fact design-failed', fact('design-failed')]]) {
      expect(text, where).toMatch(claim);
      expect(text, where).not.toMatch(/all 28|first round|one round|that has the file/i);
    }
  });

  it('backfill inputs are labelled assumed, in the prose, the facts and the heading', () => {
    expect(body).toMatch(/every number in it follows from stated assumptions/);
    expect(body).toMatch(/The sheet assumes 500,000 orders a day for 730 days, which is 365,000,000 rows, and 120 bytes a row/);
    expect(fact('backfill-rows')).toMatch(/assumed 500,000 orders a day/);
    expect(fact('backfill-size')).toMatch(/assumed 120 bytes a row/);
    const heading = body.split(/\r?\n/).find((l) => /^## Every number traces to/.test(l))!;
    expect(heading).toMatch(/arithmetic/);
  });
});
