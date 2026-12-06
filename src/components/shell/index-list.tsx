'use client';

import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type PointerEvent } from 'react';
import { HighlightPlate, hidePlate, movePlate, plateTarget } from './highlight-plate';
import { IndexRow, type IndexRowData } from './index-row';
import PreviewPane, { usePreviewTier } from './preview-pane';

const ROW = '[data-index-row]';
const rowAt = (el: EventTarget | null) => (el instanceof Element ? el.closest<HTMLElement>(ROW) : null);

// Rows are real links: Tab reaches each one and Enter opens it. Arrow Up / Down also move focus to the neighbouring
// row (clamped at the ends). One handler on the list, so rows are rendered once and nothing re-attaches.
function moveFocus(e: KeyboardEvent<HTMLUListElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const rows = [...e.currentTarget.querySelectorAll<HTMLElement>(ROW)];
  const at = rows.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  e.preventDefault();
  rows[Math.min(rows.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
}

// Hover and keyboard focus drive one plate node, created once and moved in place (never re-created). The preview pane
// (wide tier only) follows the same row. Leaving the list: the plate falls back to the focused row, else hides; the
// preview keeps the last Article, so its series link stays reachable.
export default function IndexList({ rows }: { rows: IndexRowData[] }) {
  const wrap = useRef<HTMLDivElement>(null);
  const plate = useRef<HTMLDivElement>(null);
  const input = useRef<{
    hover: HTMLElement | null;
    focus: HTMLElement | null;
    last: 'hover' | 'focus' | null;
  }>({
    hover: null,
    focus: null,
    last: null,
  });
  const [view, setView] = useState({ slug: rows[0]?.slug ?? '', lit: false });
  const wide = usePreviewTier();

  const sync = () => {
    if (!plate.current) return;
    const { hover, focus, last } = input.current;
    const row = plateTarget(hover, focus, last);
    if (!row) {
      hidePlate(plate.current);
      setView((v) => (v.lit ? { ...v, lit: false } : v));
      return;
    }
    movePlate(plate.current, row);
    const slug = row.dataset.indexRow ?? '';
    setView((v) => (v.slug === slug && v.lit ? v : { slug, lit: true }));
  };

  // A resize changes row offsets (and phone row heights): put the plate back on its row.
  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const over = (e: PointerEvent) => {
    if (e.pointerType === 'touch') return; // touch has no hover; a tap just opens the Article
    const row = rowAt(e.target);
    if (row === input.current.hover) return;
    input.current.hover = row; // null over the preview pane: the plate steps off, the preview stays
    if (row) input.current.last = 'hover';
    sync();
  };
  const leave = () => {
    input.current.hover = null;
    sync();
  };
  const focusIn = (e: FocusEvent) => {
    const row = rowAt(e.target);
    if (!row) return;
    // Only keyboard-style focus counts; a click-focused row must not leave an older focused row behind.
    const visible = row.matches(':focus-visible');
    input.current.focus = visible ? row : null;
    if (visible) input.current.last = 'focus';
    sync();
  };
  const focusOut = (e: FocusEvent) => {
    if (wrap.current?.contains(e.relatedTarget as Node | null) && rowAt(e.relatedTarget)) return; // the next row's focusin follows
    input.current.focus = null;
    sync();
  };

  if (rows.length === 0) {
    return (
      <p data-index-empty className="px-3 text-ui text-gray-11">
        Nothing is published yet.
      </p>
    );
  }
  const shown = rows.find((r) => r.slug === view.slug) ?? rows[0];
  return (
    <div
      ref={wrap}
      onPointerOver={over}
      onPointerLeave={leave}
      onFocus={focusIn}
      onBlur={focusOut}
      className="relative isolate"
    >
      <HighlightPlate ref={plate} />
      <ul aria-label="Articles, newest first" onKeyDown={moveFocus} className="m-0 list-none p-0">
        {rows.map((row) => (
          <li key={row.slug}>
            <IndexRow row={row} />
          </li>
        ))}
      </ul>
      {wide ? (
        <div className="absolute top-0 left-full ml-10 h-full">
          <div className="sticky top-14">
            <PreviewPane row={shown} lit={view.lit} />
          </div>
        </div>
      ) : null}
    </div>
  );
}
