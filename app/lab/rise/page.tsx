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
    sticker: STICKERS[i % STICKERS.length],
    year: i === 0 ? '2026' : null,
    date: '2026-11-01',
    dateLabel: 'Nov 1',
  }));
  return (
    <main id="main" className="mx-auto w-full max-w-[560px] px-4 py-12 md:px-3">
      <h1 className="sr-only">Rise lab</h1>
      <IndexList rows={rows} />
    </main>
  );
}
