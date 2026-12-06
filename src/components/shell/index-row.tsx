import Link from 'next/link';
import type { Article, Series } from '../../content';
import { useRiseOnEnter } from '../../motion/rise';
import type { StickerId } from '../art/sticker';

/** One index row as plain data, so the server page builds it once and the client list only renders it. */
export type IndexRowData = {
  slug: string;
  href: string;
  title: string;
  series: string;
  seriesSlug: string;
  summary: string;
  sticker: StickerId;
  /** True on the first row of a run of rows from one series (law of similarity). */
  showSeries: boolean;
  initial: string;
  /** `headline_fact` value and unit; absent when the Article names none. */
  count?: { value: string; unit: string };
  date: string;
  dateLabel: string;
};

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** `2026-11-01` -> `1 Nov 2026`. Parsed from the string, so server and browser agree in every locale and time zone. */
export function formatDate(iso: string): string {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

/** Articles arrive newest first from getArticles; this keeps that order and adds the per-row display facts. */
export function buildIndexRows(articles: Article[], series: Series[]): IndexRowData[] {
  const titles = new Map(series.map((s) => [s.slug, s.title]));
  return articles.map((a, i) => ({
    slug: a.slug,
    href: `/writing/${a.slug}`,
    title: a.title,
    series: titles.get(a.series) ?? a.series,
    seriesSlug: a.series,
    summary: a.summary,
    sticker: a.sticker,
    showSeries: i === 0 || articles[i - 1].series !== a.series,
    initial: (a.title.match(/[\p{L}\p{N}]/u)?.[0] ?? a.title[0]).toUpperCase(),
    count: a.headline_fact ? { value: a.headline_fact.value, unit: a.headline_fact.unit } : undefined,
    date: a.date,
    dateLabel: formatDate(a.date),
  }));
}

// 44px at 768px and up; under it the row grows to at least 64px, drops the series column and the Pirata count, and the
// meta line carries "{series} · {count} {unit}". Grid placement is explicit so the empty series cell keeps its column.
// The series label wraps to two 16px lines in a 104px column, wide enough for the longest real names ("Data Engineering
// Pipelines" breaks as "Data Engineering" / "Pipelines"); DESIGN.md's 64px was drawn with short names. A name of three
// lines or more is cut with an ellipsis, and `title` holds the whole name; the rail and the preview pane print it in full.
export function IndexRow({ row }: { row: IndexRowData }) {
  // The rise transforms the link itself, never a wrapper: a transformed ancestor becomes its offsetParent, and the
  // highlight plate reads offsetTop.
  const rise = useRiseOnEnter();
  const meta = `${row.series} · ${row.count ? `${row.count.value} ${row.count.unit}` : row.dateLabel}`;
  return (
    <Link
      ref={rise}
      href={row.href}
      data-index-row={row.slug}
      data-press
      className="grid h-11 grid-cols-[104px_24px_minmax(0,1fr)_auto] items-center gap-x-3 rounded-row px-3 text-text max-md:min-h-16 max-md:h-auto max-md:grid-cols-[24px_minmax(0,1fr)] max-md:items-start max-md:py-2.5"
    >
      <span
        data-series-label={row.showSeries ? row.series : undefined}
        title={row.showSeries ? row.series : undefined}
        className="line-clamp-2 break-words text-meta text-gray-11 max-md:hidden"
      >
        {row.showSeries ? row.series : null}
      </span>
      <span
        aria-hidden="true"
        className="flex size-6 items-center justify-center rounded-initial border border-gray-5 bg-gray-2 font-display text-row-initial"
      >
        {row.initial}
      </span>
      <span className="min-w-0">
        <span className="block truncate font-medium max-md:line-clamp-2 max-md:whitespace-normal">{row.title}</span>
        <span className="hidden text-meta text-gray-11 max-md:block">{meta}</span>
      </span>
      {row.count ? (
        <span className="flex items-baseline gap-1.5 tabular-nums max-md:hidden">
          <b className="font-display text-count-row font-normal">{row.count.value}</b>
          <span className="text-meta text-gray-11">{row.count.unit}</span>
        </span>
      ) : (
        <time dateTime={row.date} className="text-meta text-gray-11 tabular-nums max-md:hidden">
          {row.dateLabel}
        </time>
      )}
    </Link>
  );
}
