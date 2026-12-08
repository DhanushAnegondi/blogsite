import type { ReactNode } from 'react';
import type { Article, Series } from '../../content';
import { PROSE } from '../prose';
import { MARK_SRC } from '../shell/identity';
import { formatDate } from '../shell/index-row';
import Dock from './dock';
import EndCard from './end-card';
import ProgressBar from './progress-bar';
import SourceList from './source-list';
import Title from './title';
import Toc from './toc';
import TocDetails from './toc-details';

export interface ArticleLayoutProps {
  article: Article;
  /** Every published Article, newest first, for the end card's next read. */
  articles: readonly Article[];
  /** Every Series; the Article's own one gives the meta line's series token. */
  series: readonly Series[];
  /** The compiled MDX body. */
  children: ReactNode;
}

/** The selector the progress bar (S19) and any later scroll owner use for the prose. */
export const ARTICLE_BODY = '[data-article-body]';


/** "x of n" when the series lists the Article as a member, else null. */
function seriesPosition(article: Article, series: Series | undefined): string | null {
  const index = series?.members.findIndex((m) => 'slug' in m && m.slug === article.slug) ?? -1;
  return index >= 0 ? `${index + 1} of ${series!.members.length}` : null;
}

/** The meta line's tokens that must not split: the date, "x of n" and "N min read". The series title may wrap. */
const KEEP = 'whitespace-nowrap';

/** The reference's dot between meta tokens: gray-10 at 40%, decorative. */
const Dot = () => (
  <span aria-hidden="true" className="text-gray-10/40">
    •
  </span>
);

/**
 * The article template (E02-REQ-01..04, 17..19, 22, 32) on the sourcetms note page (docs/references/sourcetms.md 7,
 * issue 190). Server-rendered and static: nothing here ships client JS. Each reading aid sits in its final slot so the story
 * that replaces it touches only its own file (AD-17).
 *
 * The text fills the shell's content column (the shell owns the gutters). From 1280 the shell's aside column is as wide
 * as the rail, and "In this post" sits there, 40px right of the text; below 1280 the dock holds it instead (D1).
 * The header is the h1 and one meta line, as on the reference note (issue 251): no breadcrumbs, no cover, no dek.
 * The meta line's gaps are px (the reference's 14px rem: 3.5px 8.75px, 10.5px from lg) because --spacing stays 4px.
 * The meta line is gray-11, not the reference's gray-10: our Radix gray-10 is 3.7:1 light / 4.46:1 dark on gray-1 (AA 4.5).
 */
export default function ArticleLayout({ article, articles, series, children }: ArticleLayoutProps) {
  const own = series.find((s) => s.slug === article.series);
  const position = seriesPosition(article, own);
  return (
    <main id="main" className="relative w-full">
      <ProgressBar target={ARTICLE_BODY} />
      <article className="min-w-0">
        {/* sourcetms.md 7: the 24px author mark tops the column from 768 (below it the top bar holds the mark); the 15.5px under it puts the h1 at the reference's 39.5px below the column top. */}
        <img data-column-mark src={MARK_SRC} width={24} height={24} alt="" decoding="async" draggable={false} className="mb-[15.5px] hidden size-6 max-w-none select-none md:block" />
        <header className="mt-2 mb-[35px] md:mt-0">
          <Title title={article.title} />
          <p className="mt-[10.5px] flex flex-wrap items-center gap-x-[8.75px] gap-y-[3.5px] text-ui text-gray-11 lg:gap-x-[10.5px]">
            <time className={KEEP} dateTime={article.date}>{`${formatDate(article.date)}, ${article.date.slice(0, 4)}`}</time>
            <Dot />
            <span className={KEEP}>{`${article.readMinutes} min read`}</span>
            {/* The dot rides inside the series token, so a wrapped title takes it to row 2 and no row ends on a dot (issue 310). */}
            <span className="inline-flex gap-x-[8.75px] lg:gap-x-[10.5px]">
              <Dot />
              <span>
                {own?.title ?? article.series}
                {position && (
                  <>
                    {' · '}
                    <span className={KEEP}>{position}</span>
                  </>
                )}
              </span>
            </span>
          </p>
        </header>
        <TocDetails headings={article.headings} />
        <div data-article-body className={`${PROSE} [overflow-wrap:anywhere] [&>p:first-of-type]:text-lead [&>p:first-of-type]:text-gray-12`}>
          {children}
        </div>
        <SourceList sources={article.sources} />
        <EndCard article={article} articles={articles} series={series} />
      </article>
      <div className="absolute top-0 bottom-0 left-full ml-10 hidden w-[200px] min-[1280px]:block">
        <Toc headings={article.headings} />
      </div>
      <div className="min-[1280px]:hidden">
        <Dock headings={article.headings} />
      </div>
    </main>
  );
}
