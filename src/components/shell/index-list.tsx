'use client';

import type { KeyboardEvent } from 'react';
import { IndexRow, type IndexRowData } from './index-row';

// Rows are real links: Tab reaches each one and Enter opens it. Arrow Up / Down also move focus to the neighbouring
// row (clamped at the ends). One handler on the list, so rows are rendered once and nothing re-attaches.
function moveFocus(e: KeyboardEvent<HTMLUListElement>) {
  if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
  if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
  const rows = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-index-row]')];
  const at = rows.indexOf(document.activeElement as HTMLElement);
  if (at < 0) return;
  e.preventDefault();
  rows[Math.min(rows.length - 1, Math.max(0, at + (e.key === 'ArrowDown' ? 1 : -1)))]?.focus();
}

export default function IndexList({ rows }: { rows: IndexRowData[] }) {
  if (rows.length === 0) {
    return (
      <p data-index-empty className="px-3 text-ui text-gray-11">
        Nothing is published yet.
      </p>
    );
  }
  return (
    <ul aria-label="Articles, newest first" onKeyDown={moveFocus} className="m-0 list-none p-0">
      {rows.map((row) => (
        <li key={row.slug}>
          <IndexRow row={row} />
        </li>
      ))}
    </ul>
  );
}
