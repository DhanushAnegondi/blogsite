import Link from 'next/link';
import { useSyncExternalStore } from 'react';
import Cover from '../art/cover';
import Sticker from '../art/sticker';
import type { IndexRowData } from './index-row';

/** The wide tier (EXPERIENCE.md#responsive-and-breakpoints). Under it the pane is not rendered at all. */
export const PREVIEW_QUERY = '(min-width: 1200px)';

function subscribe(onChange: () => void) {
  const m = window.matchMedia(PREVIEW_QUERY);
  m.addEventListener('change', onChange);
  return () => m.removeEventListener('change', onChange);
}

/** False on the server and on first hydration, so the pane never ships in the markup of a narrow viewport. */
export function usePreviewTier(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(PREVIEW_QUERY).matches,
    () => false,
  );
}

/**
 * Cover card, meta line, title, summary. Everything above the summary has a fixed size (cover 280x350, title two
 * lines), so swapping the Article moves nothing (CLS 0). The corner sticker shows only while a row is hovered or
 * focused (`lit`), so at rest the pane carries no sticker. The Sticker brings its own fixed tilt (9deg at 72px). The series link is a 44px box whose negative margins give back
 * its extra height, so the meta line keeps its 16px and sits where it did. It is `relative` so the title and date that
 * overlap its box paint and hit-test below it: every pixel of the 44px answers to the link.
 */
export default function PreviewPane({ row, lit }: { row: IndexRowData; lit: boolean }) {
  return (
    <aside aria-label="Preview" data-preview className="w-70">
      <div data-preview-cover className="relative w-fit">
        <Cover slug={row.slug} title={row.title} variant="preview" />
        {lit ? (
          <span data-preview-sticker className="absolute -top-6 left-57">
            <Sticker id={row.sticker} size={72} />
          </span>
        ) : null}
      </div>
      <p data-preview-meta className="mt-5 text-meta text-gray-11">
        <Link
          href={`/series/${row.seriesSlug}`}
          className="relative -mx-1 -my-3.5 inline-flex h-11 items-center rounded-sm px-1 underline-offset-2 hover:underline"
        >
          {row.series}
        </Link>
        {/* Keyed: the series link keeps keyboard focus across Articles, while the part after it (its start moves when the series name changes width) is a new node, so it reports no layout shift. */}
        <span key={row.slug}>
          {' · '}
          <time dateTime={row.date}>{row.dateLabel}</time>
        </span>
      </p>
      <h2 className="mt-1.5 line-clamp-2 min-h-[2lh] text-title">{row.title}</h2>
      <p className="mt-2 text-ui text-gray-11">{row.summary}</p>
    </aside>
  );
}
