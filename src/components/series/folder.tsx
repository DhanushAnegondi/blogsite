import type { Stock } from '../../content/schema/series';

// Literal record so Tailwind sees every class (INV-2).
const FILL: Record<Stock, string> = {
  orange: 'bg-object-orange',
  lime: 'bg-object-lime',
  cyan: 'bg-object-cyan',
  mustard: 'bg-object-mustard',
};

/**
 * Static closed folder: the series title on its tab, decoration only. #66 replaces this file with the fan that opens
 * `covers` (all members in order, `slug` null for a planned one); the props stay.
 */
export default function Folder({ title, stock }: { title: string; stock: Stock; covers: Array<{ slug: string | null; title: string }> }) {
  return (
    <div aria-hidden="true" data-series-folder className="relative mt-[42px] w-full max-w-[320px] pt-6">
      <div className={`absolute left-0 top-0 h-6 max-w-[60%] truncate rounded-t-sm px-3 text-ui leading-6 text-object-ink ${FILL[stock]}`}>
        {title}
      </div>
      <div className={`h-[120px] rounded-b-tile rounded-tr-tile ${FILL[stock]}`} />
    </div>
  );
}
