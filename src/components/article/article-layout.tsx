import type { ReactNode } from 'react';
import type { Article, Series } from '../../content';
import Cover from '../art/cover';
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

// Prose rhythm (DESIGN.md#layout--spacing, E02-REQ-03/04/22): Inter 17/28 in a 620px column, 20px between paragraphs,
// 48px above h2, 32px above h3. h2 and h3 are 500 (design.md: hierarchy by weight 400/500 and gray step); h3 is gray-11.
// The drop cap is the first paragraph's ::first-letter in Pirata One 78/0.74 (INV-13), so the word stays whole for
// screen readers and search. Tables and code scroll inside their own box (INV-9).
const PROSE = [
  'text-body text-text',
  '[&_p]:mb-5',
  '[&>p:first-of-type]:first-letter:float-left [&>p:first-of-type]:first-letter:mt-1.5 [&>p:first-of-type]:first-letter:mr-3 [&>p:first-of-type]:first-letter:ml-1 [&>p:first-of-type]:first-letter:font-display [&>p:first-of-type]:first-letter:text-drop-cap',
  '[&_h2]:mt-12 [&_h2]:mb-3 [&_h2]:font-medium',
  '[&_h3]:mt-8 [&_h3]:mb-3 [&_h3]:font-medium [&_h3]:text-text-secondary',
  '[&_a]:underline [&_a]:underline-offset-4',
  '[&_ul]:mb-5 [&_ul]:list-disc [&_ul]:pl-6 [&_ol]:mb-5 [&_ol]:list-decimal [&_ol]:pl-6',
  '[&_blockquote]:mb-5 [&_blockquote]:border-l-2 [&_blockquote]:border-hairline [&_blockquote]:pl-4 [&_blockquote]:text-text-secondary',
  '[&_:not(pre)>code]:font-mono [&_:not(pre)>code]:text-[0.875em]',
  '[&_pre]:mb-5 [&_pre]:overflow-x-auto [&_pre]:font-mono [&_pre]:text-code',
  '[&_table]:mb-5 [&_table]:block [&_table]:max-w-full [&_table]:overflow-x-auto',
  '[&_img]:h-auto [&_img]:max-w-full',
].join(' ');

/** "{Series} · {x} of {n} · {date} · {N} min read"; "x of n" only when the series lists the Article as a member. */
function metaLine(article: Article, series: Series | undefined): string {
  const index = series?.members.findIndex((m) => 'slug' in m && m.slug === article.slug) ?? -1;
  return [series?.title ?? article.series, index >= 0 ? `${index + 1} of ${series!.members.length}` : null]
    .filter(Boolean)
    .join(' · ');
}

/**
 * The article template (E02-REQ-01..04, 17..19, 22, 32). Server-rendered and static: nothing here ships client JS.
 * Each reading aid sits in its final slot so the story that replaces it touches only its own file (AD-17).
 *
 * Wide (>= 1200): 620 column + 40 gap + 200 "In this post". Desktop and below: the column alone, the dock instead.
 * The cover box has its final size before the image loads (CLS 0): 180x225 beside the title from 768px, 96x120 on
 * phone, and lazy. LCP stays text at every tier: measured on the fixture it is the first paragraph (620px of 17/28 text
 * outweighs both the h1 and the 180x225 cover), never the cover, even with a real cover image (tests/e2e/e02-article.sh).
 */
export default function ArticleLayout({ article, articles, series, children }: ArticleLayoutProps) {
  const own = series.find((s) => s.slug === article.series);
  return (
    <main id="main" className="mx-auto w-full max-w-[668px] px-4 pt-4 pb-24 md:px-6 lg:max-w-none lg:px-0 lg:pt-12 xl:grid xl:grid-cols-[minmax(0,620px)_200px] xl:gap-x-10">
      <ProgressBar target={ARTICLE_BODY} />
      <article className="min-w-0 max-w-[620px]">
        <Breadcrumbs series={{ slug: article.series, title: own?.title ?? article.series }} article={{ slug: article.slug, title: article.title }} />
        <header className="mt-2 mb-8 grid grid-cols-[minmax(0,1fr)_96px] items-start gap-4 md:grid-cols-[minmax(0,1fr)_180px] md:items-end md:gap-6">
          <div className="min-w-0">
            <Title title={article.title} summary={article.summary} />
            <p className="mt-3 text-meta text-text-secondary tabular-nums">
              {metaLine(article, own)} · <time dateTime={article.date}>{formatDate(article.date)}</time> · {article.readMinutes} min read
            </p>
          </div>
          <Cover slug={article.slug} title={article.title} variant="phone" className="md:hidden" />
          <Cover slug={article.slug} title={article.title} variant="header" className="hidden md:block" />
        </header>
        <div data-article-body className={PROSE}>
          {children}
        </div>
        <SourceList sources={article.sources} />
        <EndCard article={article} articles={articles} series={series} />
      </article>
      <div className="hidden xl:block">
        <Toc headings={article.headings} />
      </div>
      <div className="xl:hidden">
        <Dock headings={article.headings} />
      </div>
    </main>
  );
}
