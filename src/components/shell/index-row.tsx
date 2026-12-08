import Link from 'next/link';
import type { Article } from '../../content';
import { useRiseOnEnter } from '../../motion/rise';
import type { StickerId } from '../art/sticker';

/** One index row as plain data, so the server page builds it once and the client list only renders it. */
export type IndexRowData = {
  slug: string;
  href: string;
  title: string;
  /** The per-post glyph: the Article's sticker at 14px. */
  sticker: StickerId;
  /** The year, on the first row of each year only (the left column); null on the rows after it. */
  year: string | null;
  date: string;
  dateLabel: string;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `2026-11-01` -> `Nov 1`; the year sits in the row's left column. Parsed from the string, so every locale and time
 * zone agrees. */
export function formatDate(iso: string): string {
  const [, m, d] = iso.split('-').map(Number);
  return `${MONTHS[m - 1]} ${d}`;
}

/** Articles arrive newest first from getArticles; this keeps that order and adds the per-row display facts. */
export function buildIndexRows(articles: Article[]): IndexRowData[] {
  return articles.map((a, i) => {
    const year = a.date.slice(0, 4);
    return {
      slug: a.slug,
      href: `/writing/${a.slug}`,
      title: a.title,
      sticker: a.sticker,
      year: i === 0 || articles[i - 1].date.slice(0, 4) !== year ? year : null,
      date: a.date,
      dateLabel: formatDate(a.date),
    };
  });
}

// One line per Article (issue 177, the sourcetms.md /notes pattern): [64px year | 14px glyph | title | date]. The row is 37px
// tall like the reference's (21px line, 8px above and below; the whole row is the hit area, WCAG 2.5.8 asks 24px) with 10.5px
// sides, so the plate bleeds 10.5px past the column edge (-mx). Under 768px it is a 44px target (Fitts), the year column goes,
// the title steps up to 16px and may take two lines. The glyph is the 56px sticker file
// drawn at 14px (sharp at 2x and 4x), decorative; the link's name is the title and the date.
export function IndexRow({ row }: { row: IndexRowData }) {
  // The rise transforms the link itself, never a wrapper: a transformed ancestor becomes its offsetParent, and the
  // highlight plate reads offsetTop.
  const rise = useRiseOnEnter();
  return (
    <Link
      ref={rise}
      href={row.href}
      data-index-row={row.slug}
      data-route-title={row.title}
      data-press
      className="-mx-[10.5px] grid grid-cols-[64px_14px_minmax(0,1fr)_auto] items-center gap-x-[14px] rounded-row px-[10.5px] py-2 text-ui text-text max-md:min-h-11 max-md:grid-cols-[14px_minmax(0,1fr)_auto] max-md:items-start max-md:gap-x-3 max-md:py-[10.5px]"
    >
      <span
        data-index-year={row.year ?? undefined}
        className={`text-gray-11 tabular-nums ${row.year ? 'max-md:col-span-full max-md:mb-[10.5px] max-md:text-h2 max-md:text-gray-12' : 'max-md:hidden'}`}
      >
        {row.year}
      </span>
      <img
        data-index-glyph
        src={`/stickers/${row.sticker}-56@1x.webp`}
        width={14}
        height={14}
        alt=""
        loading="lazy"
        decoding="async"
        draggable={false}
        className="block size-[14px] max-w-none select-none max-md:mt-[5px]"
      />
      <span data-index-title className="-ml-0.5 truncate max-md:ml-0 max-md:line-clamp-2 max-md:whitespace-normal max-md:text-row-phone">
        {row.title}
      </span>
      <time dateTime={row.date} className="text-right text-gray-11 tabular-nums">
        {row.dateLabel}
      </time>
    </Link>
  );
}
