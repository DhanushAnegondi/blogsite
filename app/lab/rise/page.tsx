import { notFound } from 'next/navigation';
import IndexList from '../../../src/components/shell/index-list';
import type { IndexRowData } from '../../../src/components/shell/index-row';

// Dev-only harness for tests/e2e/e01-rise.sh (#25): the real index list with 40 rows, so the page scrolls and rows
// enter after first paint (the fixtures hold three). A production build answers 404 unless ENABLE_E2E_ROUTES=1.
const STICKERS = ['hello', 'wow', 'nice', 'yay'] as const;

// Read per request: a static page would run the guard once at build time, so `ENABLE_E2E_ROUTES=1 next start` alone still gave 404.
export const dynamic = 'force-dynamic';

export default function RiseLab() {
  if (process.env.NODE_ENV === 'production' && process.env.ENABLE_E2E_ROUTES !== '1') notFound();
  const rows: IndexRowData[] = Array.from({ length: 40 }, (_, i) => ({
    slug: `row-${i + 1}`,
    href: `/writing/row-${i + 1}`,
    title: `Row ${i + 1}: a long enough title to look like a post`,
    series: 'Pipelines',
    seriesSlug: 'pipelines',
    summary: `Summary of row ${i + 1}.`,
    sticker: STICKERS[i % STICKERS.length],
    showSeries: i % 5 === 0,
    initial: 'R',
    count: i % 2 ? undefined : { value: String(100 + i), unit: 'rows/s' },
    date: '2026-11-01',
    dateLabel: '1 Nov 2026',
  }));
  return (
    <main id="main" className="mx-auto w-full max-w-[560px] px-4 py-12 md:px-3">
      <h1 className="sr-only">Rise lab</h1>
      <IndexList rows={rows} />
    </main>
  );
}
