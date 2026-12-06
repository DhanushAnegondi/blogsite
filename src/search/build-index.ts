// AD-6: the search index is built from the E01 loader, so drafts, unhumanized pieces and slugs follow the loader's one
// set of rules (INV-15) and heading anchors are the ids the article page uses (AD-4). Pure and deterministic: the
// loader's order (articles newest first, ties by slug; series by file name) is the record order.
import { getArticles, getSeries, type Article } from '../content';
import type { SearchIndex, SearchRecord } from './types';

/** E03-REQ-15: 200 KB raw. Read as 200,000 bytes, the stricter of the two readings of "KB". */
export const INDEX_LIMIT_BYTES = 200_000;

/** The raw size of the serialized index in UTF-8 bytes (not characters: CJK text is 3 bytes a character). */
export const indexBytes = (json: string): number => Buffer.byteLength(json, 'utf8');

export const serializeIndex = (index: SearchIndex): string => JSON.stringify(index);

/** The prose under each h2/h3 heading, up to the next one. `proseText` holds one line per block, headings included, so
 *  each heading is found as the next line equal to its text. A heading with no text has no line to find and no record. */
function sections(article: Article): { id: string; title: string; text: string }[] {
  const lines = article.proseText.split('\n');
  const found: { id: string; title: string; line: number }[] = [];
  let cursor = 0;
  for (const h of article.headings) {
    const line = h.text ? lines.indexOf(h.text, cursor) : -1;
    if (line < 0) continue;
    cursor = line + 1;
    found.push({ id: h.id, title: h.text, line });
  }
  return found.map((h, i) => ({ id: h.id, title: h.title, text: lines.slice(h.line + 1, found[i + 1]?.line ?? lines.length).join('\n') }));
}

export function buildSearchIndex(root?: string): SearchIndex {
  const articles = getArticles(root);
  const series = getSeries(root);
  const label = new Map(series.map((s) => [s.slug, s.title]));

  const records: SearchRecord[] = [
    ...articles.map((a): SearchRecord => ({ kind: 'article', slug: a.slug, title: a.title, summary: a.summary, series: label.get(a.series) ?? a.series, text: a.proseText })),
    ...articles.flatMap((a) =>
      sections(a).map((s): SearchRecord => ({ kind: 'heading', slug: a.slug, anchor: s.id, title: s.title, series: label.get(a.series) ?? a.series, text: s.text })),
    ),
    ...series.map((s): SearchRecord => ({ kind: 'series', slug: s.slug, title: s.title, summary: s.description, series: s.title, text: s.description })),
  ];
  return { v: 1, records };
}
