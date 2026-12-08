import type { Heading } from '../../content/headings';

/**
 * The reference note's "In this post" below 1280 (sourcetms.md 7, issue 298): a native `details` between the meta line and
 * the body, server-rendered and closed, so it needs no JS. From 1280 the aside list takes over; the dock keeps its own button.
 * Links are plain `#id` anchors, like the aside's (the provider sends mouse clicks through `scrollToId`). The -7px takes
 * the header's 35px bottom margin to the reference's 28px above the block, and the block's own 28px matches below it.
 */
export default function TocDetails({ headings }: { headings: readonly Heading[] }) {
  if (headings.length === 0) return null;
  const count = `${headings.length} ${headings.length === 1 ? 'section' : 'sections'}`;
  return (
    <details data-article-toc className="group -mt-[7px] mb-7 rounded-[12px] text-ui shadow-[inset_0_0_0_1px_var(--hairline)] min-[1280px]:hidden">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between rounded-[12px] px-3.5 font-medium text-text marker:hidden [&::-webkit-details-marker]:hidden">
        <span>In this post</span>
        <span className="flex items-center gap-[5.25px] text-meta tabular-nums after:size-2 after:shrink-0 after:rotate-45 after:border-r-[1.5px] after:border-b-[1.5px] after:border-current after:transition-transform after:duration-(--dur-plate) after:content-[''] group-open:after:-rotate-135">
          {count}
        </span>
      </summary>
      <ol className="list-none p-[3.5px]">
        {headings.map((h) => (
          <li key={h.id}>
            <a
              href={`#${encodeURIComponent(h.id)}`}
              className={`flex min-h-11 items-center rounded-lg px-[10.5px] py-1 text-ui text-text-secondary transition-colors duration-(--dur-colour) ease-(--ease) hover:text-text ${h.depth === 3 ? 'pl-[22px]' : ''}`}
            >
              {h.text}
            </a>
          </li>
        ))}
      </ol>
    </details>
  );
}
