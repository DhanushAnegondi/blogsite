'use client';

import { useLayoutEffect, useRef, type ReactNode } from 'react';

/**
 * Key of the open-block list inside `history.state`. Each history entry owns its state: Next keeps custom state when
 * the reader goes Back or Forward (and a reload keeps it too), and drops it on a new entry, so a fresh visit starts
 * collapsed while Back, Forward and reload restore the blocks (E02-REQ-24).
 */
export const INSPECT_KEY = 'inspectOpen';

/** The open block indexes stored in a history state; anything that is not a list of whole numbers is ignored. */
export function readOpen(state: unknown): number[] {
  const list = (state as Record<string, unknown> | null)?.[INSPECT_KEY];
  return Array.isArray(list) ? list.filter((n): n is number => Number.isInteger(n) && n >= 0) : [];
}

/** A copy of `state` that records `open`, keeping every other key (Next's own) and dropping ours when none is open. */
export function writeOpen(state: unknown, open: readonly number[]): Record<string, unknown> {
  const next = { ...(state as Record<string, unknown> | null) };
  if (open.length) next[INSPECT_KEY] = [...open];
  else delete next[INSPECT_KEY];
  return next;
}

const blocks = (): HTMLDetailsElement[] => [...document.querySelectorAll<HTMLDetailsElement>('details[data-inspect]')];

type InspectProps = { id?: string; title: string; children: ReactNode };

/**
 * A long explanation the reader opens on purpose (E02-REQ-09). It is a native details/summary, rendered collapsed on
 * the server, so click, Enter, Space and tap toggle it with JavaScript off. With JavaScript, `aria-expanded` is added to
 * the summary and flipped on every toggle, and the open blocks of the page are kept in the history entry. An `id` makes the
 * block a jump target: a concept card's Read more (and any in-page link) opens it and lands on it (issue 215).
 * Nothing re-renders: the element is created once and updated in place.
 */
export function Inspect({ id, title, children }: InspectProps) {
  const ref = useRef<HTMLDetailsElement>(null);

  useLayoutEffect(() => {
    const el = ref.current;
    const summary = el?.querySelector(':scope > summary');
    if (!el || !summary) return;
    const index = () => blocks().indexOf(el);
    const sync = () => summary.setAttribute('aria-expanded', String(el.open));

    // Before paint, so scroll restoration lands on the final layout.
    if (readOpen(window.history.state).includes(index())) el.open = true;
    sync();

    const onToggle = () => {
      sync();
      const open = blocks().flatMap((b, i) => (b.open ? [i] : []));
      window.history.replaceState(writeOpen(window.history.state, open), '');
    };
    el.addEventListener('toggle', onToggle);
    return () => el.removeEventListener('toggle', onToggle);
  }, []);

  return (
    <details ref={ref} id={id} data-inspect="" className="group my-6 rounded-[12px] border border-hairline bg-tile">
      <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 rounded-[12px] px-4 text-ui font-medium text-text marker:hidden [&::-webkit-details-marker]:hidden after:size-2 after:shrink-0 after:rotate-45 after:border-r-[1.5px] after:border-b-[1.5px] after:border-current after:transition-transform after:duration-(--dur-plate) after:content-[''] group-open:after:-rotate-135">
        {title}
      </summary>
      <div className="px-4 pt-1">{children}</div>
    </details>
  );
}
