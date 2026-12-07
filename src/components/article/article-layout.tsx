import type { ReactNode } from 'react';
import type { Article, Series } from '../../content';
import Cover from '../art/cover';
import { PROSE } from '../prose';
import { formatDate } from '../shell/index-row';
import Breadcrumbs from './breadcrumbs';
import Dock from './dock';
import EndCard from './end-card';
import ProgressBar from './progress-bar';
import SourceList from './source-list';
import Title from './title';
import Toc from './toc';

export interface ArticleLayoutProps {
  article: Article;
  /** Every published Article, newest first, for the end card's next read. */
  articles: readonly Article[];
  /** Every Series; the Article's own one gives the breadcrumb and the meta line. */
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

/**
 * The article template (E02-REQ-01..04, 17..19, 22, 32) on the sourcetms note page (docs/references/sourcetms.md 7,
 * issue 190). Server-rendered and static: nothing here ships client JS. Each reading aid sits in its final slot so the story
 * that replaces it touches only its own file (AD-17).
 *
 * The text fills the shell's content column (the shell owns the gutters). From 1280 the shell's aside column is as wide
 * as the rail, and "In this post" sits there, 40px right of the text; below 1280 the dock holds it instead (D1).
 * One 96x120 cover box beside the title at every width, sized before the image loads (CLS 0), so the header keeps the
 * reference's height and the LCP stays text (D3).
 * The meta line is gray-11, not the reference's gray-10: our Radix gray-10 is 3.7:1 light / 4.46:1 dark on gray-1 (AA 4.5).
 */
export default function ArticleLayout({ article, articles, series, children }: ArticleLayoutProps) {
  const own = series.find((s) => s.slug === article.series);
  const position = seriesPosition(article, own);
  return (
    <main id="main" className="relative w-full">
      <ProgressBar target={ARTICLE_BODY} />
      <article className="min-w-0">
        <Breadcrumbs series={{ slug: article.series, title: own?.title ?? article.series }} article={{ slug: article.slug, title: article.title }} />
        <header className="mt-7 mb-9 grid grid-cols-[minmax(0,1fr)_96px] items-start gap-6">
          <div className="min-w-0">
            <Title title={article.title} summary={article.summary} />
            <p className="mt-[7px] text-ui text-gray-11 tabular-nums">
              {own?.title ?? article.series}
              {position && (
                <>
                  {' · '}
                  <span className={KEEP}>{position}</span>
                </>
              )}
              {' · '}
              <time className={KEEP} dateTime={article.date}>{`${formatDate(article.date)}, ${article.date.slice(0, 4)}`}</time>
              {' · '}
              <span className={KEEP}>{`${article.readMinutes} min read`}</span>
            </p>
          </div>
          <Cover slug={article.slug} title={article.title} variant="phone" />
        </header>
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
