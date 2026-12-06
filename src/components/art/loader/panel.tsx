'use client';

// The visible route loader (#38), loaded by dynamic import from route-loader.tsx (E05-REQ-21): a clip box over the
// content area only (never the rail or the top bar), up to 3 stickers dealt onto a pile one per 400ms, then a
// curved-edge wipe up. No focus move, no scroll lock; it sits under the palette and the menu sheet.
import { type CSSProperties, useEffect, useLayoutEffect, useState } from 'react';
import Sticker, { type StickerId } from '../sticker';
import css from './panel.module.css';

export interface LoaderPanelProps {
  phase: 'shown' | 'exiting';
  title: string;
  pile: StickerId[];
}

type Box = { left: number; top: number; width: number; height: number; column: number };

/** The content column: the parent of the page's `<main>` (right of the rail); null on harness pages, which have no shell. */
function contentColumn(): HTMLElement | null {
  const column = document.getElementById('main')?.parentElement;
  return column && column !== document.body ? column : null;
}

/**
 * The content area: from the column's left edge to the viewport's right edge, from the column's top (under the top bar
 * while it is in view) to the viewport bottom; `column` is the column's visible width, so the pile centres on the
 * column, not on the right margin. Harness pages get the whole viewport.
 */
function contentBox(): Box {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const column = contentColumn();
  if (!column) return { left: 0, top: 0, width: vw, height: vh, column: vw };
  const r = column.getBoundingClientRect();
  const left = Math.min(vw, Math.max(0, r.left));
  const top = Math.min(vh, Math.max(0, r.top));
  return { left, top, width: vw - left, height: vh - top, column: Math.max(0, Math.min(vw, r.right) - left) };
}

export default function LoaderPanel({ phase, title, pile }: LoaderPanelProps) {
  const [box, setBox] = useState<Box | null>(null);
  const [said, setSaid] = useState('');

  // Measured before the first paint, and again if the window changes size while it shows. The column under it is
  // busy for as long as the panel is up.
  useLayoutEffect(() => {
    const measure = () => setBox(contentBox());
    measure();
    const column = contentColumn();
    column?.setAttribute('aria-busy', 'true');
    window.addEventListener('resize', measure);
    return () => {
      window.removeEventListener('resize', measure);
      column?.removeAttribute('aria-busy');
    };
  }, []);

  // A live region that arrives already holding text is often not announced: mount it empty, fill it a frame later.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setSaid(`Loading ${title}`));
    return () => cancelAnimationFrame(frame);
  }, [title]);

  if (!box) return null;
  const { column, ...place } = box;
  return (
    <div className={css.clip} style={{ ...place, '--column': `${column}px` } as CSSProperties} data-route-loader={phase}>
      <div className={css.sheet}>
        <div className={css.curve} />
        <div className={css.pile} aria-hidden="true">
          {pile.map((id, i) => (
            <span key={id} className={css.card} style={{ '--card': i } as CSSProperties}>
              <Sticker id={id} size={64} />
            </span>
          ))}
        </div>
        <p role="status" className={`${css.label} text-ui text-text-secondary`}>
          {said}
        </p>
      </div>
    </div>
  );
}
