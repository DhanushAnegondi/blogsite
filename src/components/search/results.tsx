'use client';

// The palette's result list (#62, E03-REQ-09..16, EXPERIENCE.md#5): grouped Articles, Headings, Series, Actions; the box
// shows 8 rows in full and scrolls natively under the page's scroll lock (`data-lenis-prevent`, AD-19). Contract with
// palette.tsx (not edited here): `id` is the listbox the input's `aria-controls` names; `query` is the input's text;
// `input` is the combobox, for key handling and `aria-activedescendant`; `onClose` closes the palette; `session` changes
// each time the palette has closed, so a reopen starts on row 1 even when the query is the same (issue 221).
import { useRouter } from 'next/navigation';
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react';
import { scrollToId } from '../../motion/scroll';
import { capHeight, groups, isNoResult, loadIndex, statusText, type Row } from '../../search/groups';
import type { SearchIndex } from '../../search/types';
import EmptyState from '../art/empty-state';
import { HighlightPlate, movePlate } from '../shell/highlight-plate';
import { readTheme } from '../shell/theme-logic';
import { flip } from '../shell/theme-toggle';
import ResultRow from './result-row';

export type ResultsProps = {
  id: string;
  query: string;
  session: number;
  input: RefObject<HTMLInputElement | null>;
  onClose: () => void;
};

const EMPTY: SearchIndex = { v: 1, records: [] };
let loading: Promise<SearchIndex> | null = null;
/** One fetch at a time; a failed one is forgotten, so the next keystroke retries. */
function fetchIndex(): Promise<SearchIndex> {
  if (!loading) {
    loading = loadIndex();
    loading.catch(() => {
      loading = null;
    });
  }
  return loading;
}
// This chunk is imported when the browser is idle (AD-6, AD-11), so the index is on its way before the first open.
if (typeof window !== 'undefined') void fetchIndex().catch(() => {});

export default function Results({ id, query, session, input, onClose }: ResultsProps) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLDivElement>(null);
  const [index, setIndex] = useState<SearchIndex | null>(null);
  // The query a load failed on: typing anything else is a retry, so the state is loading again until it settles.
  const [failedOn, setFailedOn] = useState<string | null>(null);
  const [picked, setPicked] = useState({ query, session, at: 0 });

  const status = index ? 'ready' : failedOn === query ? 'failed' : 'loading';
  const gs = groups(index ?? EMPTY, query);
  const rows = gs.flatMap((g) => g.items);
  const active = picked.query === query && picked.session === session ? Math.min(picked.at, rows.length - 1) : 0; // a new query or a reopen starts at row 1
  const optionId = (i: number) => `${id}-o${i}`;
  const titleOf = (slug: string) => index?.records.find((r) => r.kind === 'article' && r.slug === slug)?.title;

  useEffect(() => {
    if (index) return;
    let live = true;
    fetchIndex().then(
      (loaded) => live && setIndex(loaded),
      () => live && setFailedOn(query),
    );
    return () => {
      live = false;
    };
  }, [index, query]);

  const run = (row: Row) => {
    onClose(); // first: the scroll lock is released before the navigation lands
    if (row.kind === 'action') flip(readTheme(document.documentElement.dataset.theme) ?? 'light');
    // Next frame: the close has released the lock by then, and Lenis.start() drops a scroll started before it.
    else if (row.kind === 'heading' && location.pathname === `/writing/${row.slug}`) requestAnimationFrame(() => scrollToId(row.anchor ?? ''));
    else if (row.kind === 'heading') router.push(`/writing/${row.slug}#${row.anchor}`);
    else router.push(`/${row.kind === 'series' ? 'series' : 'writing'}/${row.slug}`);
  };

  // Keys stay in the input (the combobox): arrows move the selection, Enter runs it.
  useEffect(() => {
    const el = input.current;
    if (!el) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.isComposing || e.keyCode === 229) return;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        setPicked({ query, session, at: Math.max(0, Math.min(rows.length - 1, active + (e.key === 'ArrowDown' ? 1 : -1))) });
      } else if ((e.key === 'Home' || e.key === 'End') && !e.shiftKey) {
        // Only at the caret's edge: elsewhere Home/End move the caret, as in any text field.
        const edge = e.key === 'Home' ? 0 : el.value.length;
        if (el.selectionStart !== edge || el.selectionEnd !== edge) return;
        e.preventDefault();
        setPicked({ query, session, at: e.key === 'Home' ? 0 : Math.max(0, rows.length - 1) });
      } else if (e.key === 'Enter') {
        e.preventDefault();
        run(rows[active]);
      }
    };
    el.addEventListener('keydown', onKey);
    return () => el.removeEventListener('keydown', onKey);
  });

  // The selection: the input names it, the box shows it, the plate slides onto it.
  useEffect(() => {
    const row = document.getElementById(optionId(active));
    input.current?.setAttribute('aria-activedescendant', optionId(active));
    if (!row || !plate.current || !box.current) return;
    if (active === 0) box.current.scrollTop = 0; // row 1's group label stays in view
    else row.scrollIntoView({ block: 'nearest' });
    movePlate(plate.current, row);
  });

  // Scroll-edge fades (EXPERIENCE.md#5): top only when scrolled, bottom only when rows are below. Set on the node, not in
  // state, so the mask lands in the same frame as the scroll; also after every render, as results change without a scroll.
  // scroll-py-10 on the box keeps a keyboard-selected row (scrollIntoView) clear of the 40px fades.
  const sync = () => {
    const el = box.current;
    if (!el) return;
    el.dataset.atTop = String(el.scrollTop <= 0);
    el.dataset.atEnd = String(el.scrollTop + el.clientHeight >= el.scrollHeight - 1);
  };
  useLayoutEffect(sync);

  let at = 0;
  return (
    <>
      <div
        ref={box}
        data-results
        data-lenis-prevent
        onScroll={sync}
        style={{ maxHeight: capHeight(gs) }}
        className="touch-pan-y overflow-y-auto overscroll-contain scroll-py-10 px-[10.5px] [--mb:0px] [--mt:0px] [mask-image:linear-gradient(to_bottom,transparent,#000_var(--mt),#000_calc(100%_-_var(--mb)),transparent)] data-[at-end=false]:[--mb:40px] data-[at-top=false]:[--mt:40px]"
      >
        {status === 'ready' && isNoResult(query, rows.filter((r) => r.kind !== 'action')) && <EmptyState kind="search" query={query} />}
        <div id={id} role="listbox" aria-label="Results" className="relative isolate">
          <HighlightPlate ref={plate} selected />
          {gs.map((g) => (
            <div key={g.label} role="group" aria-labelledby={`${id}-${g.label}`}>
              <div id={`${id}-${g.label}`} role="presentation" className="flex h-7 items-end pb-1 text-small text-gray-11">
                {g.label}
              </div>
              {g.items.map((row) => {
                const i = at++;
                const hint = row.kind === 'article' ? row.series : row.kind === 'heading' ? titleOf(row.slug) : undefined;
                return (
                  <ResultRow
                    key={optionId(i)}
                    id={optionId(i)}
                    row={row}
                    hint={hint}
                    selected={i === active}
                    onRun={() => run(row)}
                    onSelect={() => i !== active && setPicked({ query, session, at: i })}
                  />
                );
              })}
            </div>
          ))}
        </div>
        {status === 'failed' && <p className="py-3 text-ui text-gray-11">Search did not load. Type to retry.</p>}
      </div>
      <p role="status" aria-live="polite" className="sr-only">
        {statusText(status, query, gs)}
      </p>
    </>
  );
}
