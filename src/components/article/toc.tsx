'use client';

import { useEffect, useRef, useState } from 'react';
import type { Heading } from '../../content/headings';
import { whenScrollMotion, type ScrollMotionSetup } from '../../motion/scroll';

export interface TocProps {
  /** The Article's h2/h3 list from the loader, in document order; `id` is the anchor in the page (AD-4). */
  headings: readonly Heading[];
}

/** A heading that is in the page: its anchor id and its element. */
export interface TocItem {
  id: string;
  el: Element;
}

// The reading line: a heading is "passed" once its top is a quarter of the window from the top. A line at the very top
// would leave a last heading the page cannot scroll that far unmarked, and an anchor jump lands the heading at
// --anchor-offset (24px), well inside this line. clamp() pulls a line the page cannot scroll to back to the end of the
// page, so at the bottom the last heading is current even when its section is short.
const LINE = 'clamp(top 25%)';
/** Body height changes (an Inspect block opens, a font or image lands) move every later heading: re-measure after a pause. */
const REMEASURE_MS = 150;

/**
 * The reading mark (E02-REQ-06, AD-19). One ScrollTrigger per heading runs from its line to the next heading's line (the
 * last one to the end of the page), so its `onToggle` says "the reader is in this section" and nothing listens to
 * scroll itself. The current heading is the last one in document order whose section is active, so a jump (anchor,
 * Back, End) reports in any order and a clamped line at the page end cannot leave two marks. Returns the cleanup.
 */
export function trackHeadings(
  { ScrollTrigger }: Parameters<ScrollMotionSetup>[0],
  items: readonly TocItem[],
  body: Element,
  onChange: (id: string | null) => void,
): () => void {
  const active = new Set<number>();
  let current: string | null = null;
  const set = (index: number, on: boolean) => {
    if (on) active.add(index);
    else active.delete(index);
    const last = active.size ? Math.max(...active) : -1;
    const next = last < 0 ? null : items[last].id;
    if (next === current) return;
    current = next;
    onChange(current);
  };
  const triggers = items.map(({ el }, i) => {
    const next = items[i + 1];
    return ScrollTrigger.create({
      trigger: el,
      start: LINE,
      ...(next
        ? { endTrigger: next.el, end: LINE }
        : { end: () => ScrollTrigger.maxScroll(window) + 1 }), // progress 1 would end it, so it runs one past the bottom
      onToggle: (self) => set(i, self.isActive),
    });
  });

  let height = body.getBoundingClientRect().height;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const watch = new ResizeObserver(() => {
    const now = body.getBoundingClientRect().height;
    if (now === height) return;
    height = now;
    clearTimeout(timer);
    timer = setTimeout(() => ScrollTrigger.refresh(), REMEASURE_MS);
  });
  watch.observe(body);

  return () => {
    clearTimeout(timer);
    watch.disconnect();
    for (const trigger of triggers) trigger.kill();
  };
}

// sourcetms.md 10.3: 14/21 links (gray-11) in a 1px gray-4 rail, the current one gray-12 on a 2px rail (the padding gives the
// pixel back, so nothing shifts). Rows are 44px (INV-6); h3 sits 12px deeper. The colour change takes --dur-colour, which
// is 0 under reduced motion (INV-4). Focus rings are inset: the list scrolls when it is taller than the window, which
// would clip an outside ring.
const LINK =
  'flex min-h-11 items-center border-l border-hairline py-1 text-ui text-text-secondary transition-colors duration-(--dur-colour) ease-(--ease) hover:text-text focus-visible:-outline-offset-2 aria-[current]:border-l-2 aria-[current]:border-gray-12 aria-[current]:text-text';
const INDENT = { 2: 'pl-2.5 aria-[current]:pl-[9px]', 3: 'pl-[22px] aria-[current]:pl-[21px]' } as const;

/**
 * A list taller than the window scrolls inside itself: keep the marked row in it, and with no row marked show the
 * title and first rows again.
 */
export function keepMarkInView(
  box: { scrollTop: number; clientHeight: number },
  row: { offsetTop: number; offsetHeight: number } | null,
): void {
  if (!row) box.scrollTop = 0;
  else if (row.offsetTop < box.scrollTop) box.scrollTop = row.offsetTop;
  else if (row.offsetTop + row.offsetHeight > box.scrollTop + box.clientHeight) {
    box.scrollTop = row.offsetTop + row.offsetHeight - box.clientHeight;
  }
}

/**
 * The sticky "In this post" list from 1280px (E02-REQ-05/06, issue 190 D1). The layout owns the breakpoint: this renders inside a slot
 * that is only shown at 1280px and up, and that slot stretches the full article height so this root can be
 * `position: sticky` (no transformed ancestor: Lenis moves the document, not a wrapper). Links are plain `#id` anchors:
 * the provider sends mouse clicks through `scrollToId`, and keyboard or reduced-motion activation scrolls natively to
 * the same --anchor-offset. The mark is set on the links already in the page, so a runtime that never loads leaves a
 * working list with no mark.
 */
export default function Toc({ headings }: TocProps) {
  const [current, setCurrent] = useState<string | null>(null);
  const nav = useRef<HTMLElement>(null);

  useEffect(() => {
    if (headings.length === 0) return;
    return whenScrollMotion((runtime) => {
      const items = headings.flatMap(({ id }) => {
        const el = document.getElementById(id);
        return el ? [{ id, el }] : [];
      });
      const body = items[0]?.el.closest('[data-article-body]');
      if (!body) return;
      return trackHeadings(runtime, items, body, setCurrent);
    });
  }, [headings]);

  useEffect(() => {
    const box = nav.current;
    if (!box) return;
    keepMarkInView(box, current ? [...box.querySelectorAll('a')].find((a) => a.dataset.id === current) ?? null : null);
  }, [current]);

  if (headings.length === 0) return null;
  return (
    <nav
      ref={nav}
      aria-label="In this post"
      data-lenis-prevent
      className="sticky top-12 max-h-[calc(100dvh-6rem)] overflow-y-auto"
    >
      <p className="mb-2 text-ui font-medium text-text">In this post</p>
      {headings.map((h) => (
        <a
          key={h.id}
          href={`#${encodeURIComponent(h.id)}`}
          data-id={h.id}
          data-depth={h.depth}
          aria-current={h.id === current ? 'location' : undefined}
          className={`${LINK} ${INDENT[h.depth]}`}
        >
          {h.text}
        </a>
      ))}
    </nav>
  );
}
