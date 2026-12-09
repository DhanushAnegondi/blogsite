// AD-6: the palette's own linear ranker over `/search-index.json` (#59). No library: the index is a few hundred KB, one
// query is a scan. Tiers: a title hit (article or series title) beats a heading hit (a heading record's title) beats a
// body hit (prose, summary or series name). Inside a tier an exact word beats a prefix, a prefix beats a typo, then the
// index order stands. Postel: any case, accents ignored, prefixes from 2 letters, one typo from 5 letters.
import type { SearchIndex, SearchRecord } from './types';

type RankTier = 'title' | 'heading' | 'body';
export type Hit = { record: SearchRecord; tier: RankTier };

/** Shortest query word that matches a prefix (E03-REQ-11). */
export const MIN_PREFIX = 2;
/** Shortest query word, and shortest indexed word, that may match with one typo (E03-REQ-11). */
export const MIN_FUZZY = 5;

const TIERS: RankTier[] = ['title', 'heading', 'body'];
/** Match quality inside a tier: lower is better. */
const EXACT = 0;
const PREFIX = 1;
const TYPO = 2;

/** Lower case, accents dropped, split into letter and digit runs. */
export function words(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/\p{M}+/gu, '')
    .normalize('NFC')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

type Prepared = { record: SearchRecord; title: string[]; body: string[]; titleTier: number };
// Tokens are built once per index object (the palette fetches the index once); an index is never edited after that.
const cache = new WeakMap<SearchIndex, Prepared[]>();

function prepare(index: SearchIndex): Prepared[] {
  let prepared = cache.get(index);
  if (!prepared) {
    prepared = index.records.map((record) => ({
      record,
      title: words(record.title),
      body: words(`${record.summary ?? ''}\n${record.series}\n${record.text}`),
      titleTier: record.kind === 'heading' ? 1 : 0,
    }));
    cache.set(index, prepared);
  }
  return prepared;
}

/** How well `term` matches the best of `list`: EXACT, PREFIX, TYPO, or -1. */
function match(term: string, list: string[]): number {
  const fuzzy = Array.from(term).length >= MIN_FUZZY;
  let best = -1;
  for (const w of list) {
    if (w === term) return EXACT;
    if (best === PREFIX) continue;
    if (w.startsWith(term)) best = PREFIX;
    // A code point can be two UTF-16 units, so a length gap of 2 can still be one edit; only a wider gap is out.
    else if (best < 0 && fuzzy && w.length >= MIN_FUZZY && Math.abs(w.length - term.length) <= 2 && Array.from(w).length >= MIN_FUZZY && editDistance(term, w) === 1) best = TYPO;
  }
  return best;
}

/** Records that match every word of `query`, best first. An empty or one-letter query matches nothing. */
export function rank(index: SearchIndex, query: string): Hit[] {
  const terms = [...new Set(words(query).filter((t) => Array.from(t).length >= MIN_PREFIX))]; // #179: a pasted repeat scans once
  if (terms.length === 0) return [];
  const scored: { hit: Hit; tier: number; quality: number; at: number }[] = [];
  prepare(index).forEach((p, at) => {
    let tier = 0;
    let quality = 0;
    for (const term of terms) {
      // A term's tier is the title's when the title has it, else body; the record sits in the tier of its weakest term.
      let q = match(term, p.title);
      let t = p.titleTier;
      if (q < 0) {
        q = match(term, p.body);
        t = 2;
      }
      if (q < 0) return;
      tier = Math.max(tier, t);
      quality += q;
    }
    scored.push({ hit: { record: p.record, tier: TIERS[tier] }, tier, quality, at });
  });
  return scored.sort((a, b) => a.tier - b.tier || a.quality - b.quality || a.at - b.at).map((s) => s.hit);
}

// Restricted Damerau-Levenshtein (optimal string alignment): insert, delete, substitute and swap two neighbours each
// cost 1. Works on code points so an emoji or a CJK character is one edit, not two.
export function editDistance(a: string, b: string): number {
  const x = Array.from(a);
  const y = Array.from(b);
  let prev2: number[] = [];
  let prev = Array.from({ length: y.length + 1 }, (_, j) => j);
  for (let i = 1; i <= x.length; i++) {
    const row = [i];
    for (let j = 1; j <= y.length; j++) {
      const cost = x[i - 1] === y[j - 1] ? 0 : 1;
      row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + cost);
      if (i > 1 && j > 1 && x[i - 1] === y[j - 2] && x[i - 2] === y[j - 1]) row[j] = Math.min(row[j], prev2[j - 2] + 1);
    }
    prev2 = prev;
    prev = row;
  }
  return prev[y.length];
}
