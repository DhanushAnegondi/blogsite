import Link from 'next/link';
import type { Article, Series } from '../../content';
import QslCard from '../art/qsl/qsl-card';
import { stickerSrc } from '../art/sticker';
import { nextRead } from './next-read';

export interface EndCardProps {
  /** The Article being read. */
  article: Article;
  /** Every published Article, newest first (getArticles), for the next-read rule (E02-REQ-23). */
  articles: readonly Article[];
  /** Every Series (getSeries), for call letters, stock and the member number. */
  series: readonly Series[];
}

const LINK = 'inline-flex min-h-11 items-center underline underline-offset-4';

/**
 * The QSL end card and the Next read / Back to series links (E02-REQ-20/23). A server component: it owns its 64px top
 * margin (DESIGN.md rhythm). The card's fields come from the frontmatter and the series file; the read time is the
 * loader's (AD-5, prose only), never counted again here.
 */
export default function EndCard({ article, articles, series }: EndCardProps) {
  const { next, endOfSeries, member, of } = nextRead(article, articles, series); // throws when the series file is missing
  const own = series.find((s) => s.slug === article.series)!;
  return (
    <section aria-label="End of article" className="mt-16">
      <QslCard
        variant="end"
        stock={own.stock}
        callLetters={own.call_letters}
        member={member}
        of={of}
        date={article.date}
        minutes={article.readMinutes}
        sticker={stickerSrc(article.sticker, 280, 2)}
        handle={own.title}
        remarks={endOfSeries ? 'END OF SERIES' : next?.title}
      />
      <div className="mt-4 flex flex-col items-start gap-x-8 sm:flex-row sm:flex-wrap sm:items-center">
        {next && (
          <Link href={`/writing/${next.slug}`} className={`${LINK} text-ui font-medium text-gray-12`}>
            <span className="line-clamp-2">Next read: {next.title}</span>
          </Link>
        )}
        <Link href={`/series/${own.slug}`} className={`${LINK} text-ui text-gray-11`}>
          Back to {own.title}
        </Link>
      </div>
    </section>
  );
}
