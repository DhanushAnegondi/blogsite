import type { Article, Series } from '../../content';

export interface NextRead {
  /** The Article to offer, or null when the site holds nothing else to read. */
  next: Article | null;
  endOfSeries: boolean;
  /** The Article's place in its series, 1-based; never 0 (the card rejects it). */
  member: number;
  of: number;
}

/**
 * The next-read rule (E02-REQ-23). A listed Article offers the first later member that is a published Article; planned
 * members and drafts (not in `articles`, which holds published ones only) are skipped. With none left, or for an Article
 * its series does not list (treated as appended after the last member), the series ends and the newest Article of
 * another series is offered. `articles` is newest first.
 */
export function nextRead(article: Article, articles: readonly Article[], all: readonly Series[]): NextRead {
  const own = all.find((s) => s.slug === article.series);
  if (!own) throw new Error(`end card: no series "${article.series}" for "${article.slug}"`);
  const index = own.members.findIndex((m) => 'slug' in m && m.slug === article.slug);
  const later = index < 0 ? [] : own.members.slice(index + 1);
  const bySlug = new Map(articles.map((a) => [a.slug, a]));
  const inSeries = later.flatMap((m) => ('slug' in m && bySlug.get(m.slug)) || []);
  if (inSeries.length) return { next: inSeries[0], endOfSeries: false, member: index + 1, of: own.members.length };
  const unlisted = index < 0;
  return {
    next: articles.find((a) => a.series !== article.series) ?? null,
    endOfSeries: true,
    member: unlisted ? own.members.length + 1 : index + 1,
    of: unlisted ? own.members.length + 1 : own.members.length,
  };
}
