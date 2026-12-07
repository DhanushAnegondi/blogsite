// The palette's result list as data (#62, AD-6): the index fetch, its shape guard, the grouping, the box's cap height and
// the live-region text. Pure (no React, no next/*), nothing runs at import, so Vitest imports it in node.
import { MIN_PREFIX, rank, words } from './rank';
import type { SearchIndex, SearchRecord } from './types';

/** A row's height (h-11, the 44px target, E03-REQ-16), a group label's height (h-7), and the rows the box shows at once. */
export const ROW = 44;
export const LABEL = 28;
export const MAX_ROWS = 8;

export type Action = { kind: 'action'; title: string };
export type Row = SearchRecord | Action;
export type Group = { label: 'Articles' | 'Headings' | 'Series' | 'Actions'; items: Row[] };
export type Status = 'loading' | 'failed' | 'ready';

export const SWITCH_THEME: Action = { kind: 'action', title: 'Switch theme' };

/** The trust boundary: anything but a v1 index with a records array throws, so a bad body never reaches render. */
export function parseIndex(json: unknown): SearchIndex {
  const idx = json as SearchIndex | null | undefined;
  if (idx?.v !== 1 || !Array.isArray(idx.records)) throw new Error('search index: expected { v: 1, records: [] }');
  return idx;
}

export async function loadIndex(): Promise<SearchIndex> {
  const r = await fetch('/search-index.json');
  if (!r.ok) throw new Error(`search index: HTTP ${r.status}`);
  return parseIndex(await r.json());
}

/** The ranker's own rule: a query searches once one word is MIN_PREFIX letters long; below that it is "empty". */
const searches = (query: string) => words(query).some((w) => Array.from(w).length >= MIN_PREFIX);

export const isNoResult = (query: string, hits: readonly unknown[]) => searches(query) && hits.length === 0;

/** Articles, Headings, Series, then Actions; empty groups dropped. An empty query lists the 3 newest Articles and 4 Series. */
export function groups(index: SearchIndex, query: string): Group[] {
  const records = searches(query)
    ? rank(index, query).map((h) => h.record)
    : [...index.records.filter((r) => r.kind === 'article').slice(0, 3), ...index.records.filter((r) => r.kind === 'series').slice(0, 4)];
  const of = (kind: SearchRecord['kind']) => records.filter((r) => r.kind === kind);
  const all: Group[] = [
    { label: 'Articles', items: of('article') },
    { label: 'Headings', items: of('heading') },
    { label: 'Series', items: of('series') },
    { label: 'Actions', items: [SWITCH_THEME] },
  ];
  return all.filter((g) => g.items.length > 0);
}

/** The box shows MAX_ROWS rows in full: their height plus the labels of the groups that start within them. */
export function capHeight(gs: Group[]): number {
  let row = 0;
  let labels = 0;
  for (const g of gs) {
    if (row < MAX_ROWS) labels++;
    row += g.items.length;
  }
  return MAX_ROWS * ROW + LABEL * labels;
}

/** The polite live region's text (AC-7). The Actions row is not a result. */
export function statusText(status: Status, query: string, gs: Group[]): string {
  if (status === 'loading') return '';
  if (status === 'failed') return 'Search did not load. Type to retry.';
  if (!searches(query)) return 'Recent articles and series';
  const n = gs.reduce((sum, g) => sum + (g.label === 'Actions' ? 0 : g.items.length), 0);
  return n === 0 ? 'No results' : n === 1 ? '1 result' : `${n} results`;
}
