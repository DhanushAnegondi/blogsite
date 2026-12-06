import type { Article, Series } from '../../content';

export interface EndCardProps {
  /** The Article being read. */
  article: Article;
  /** Every published Article, newest first (getArticles), for the next-read rule (E02-REQ-23). */
  articles: readonly Article[];
  /** Every Series (getSeries), for call letters and the member number. */
  series: readonly Series[];
}

/**
 * Stub (#47, AD-17 pattern): the QSL end card and the Next read / Back to series links (E02-REQ-20/23). S18 replaces
 * this file and keeps the props; it owns its 64px top margin (DESIGN.md rhythm).
 */
const EndCard: (props: EndCardProps) => null = () => null;

export default EndCard;
