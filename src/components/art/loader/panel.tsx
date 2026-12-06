'use client';

// The visible route loader (#38), loaded by dynamic import from route-loader.tsx (E05-REQ-21): a clip box over the
// content area only (never the rail or the top bar), up to 3 stickers dealt onto a pile one per 400ms, then a
// curved-edge wipe up. No focus move, no scroll lock; it sits under the palette and the menu sheet.
import { type CSSProperties, useLayoutEffect, useState } from 'react';
import Sticker, { type StickerId } from '../sticker';
import css from './panel.module.css';

export interface LoaderPanelProps {
  phase: 'shown' | 'exiting';
  title: string;
  pile: StickerId[];
}

type Box = { left: number; top: number; width: number; height: number };

/**
 * The content area: from the left edge of the content column (the parent of the page's `<main>`, right of the rail)
 * to the viewport's right edge, from the column's top (under the top bar while it is in view) to the viewport bottom.
 * Harness pages, which have no shell, get the whole viewport.
 */
function contentBox(): Box {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const column = document.getElementById('main')?.parentElement;
  if (!column || column === document.body) return { left: 0, top: 0, width: vw, height: vh };
  const r = column.getBoundingClientRect();
  const left = Math.min(vw, Math.max(0, r.left));
  const top = Math.min(vh, Math.max(0, r.top));
  return { left, top, width: vw - left, height: vh - top };
}

export default function LoaderPanel({ phase, title, pile }: LoaderPanelProps) {
  const [box, setBox] = useState<Box | null>(null);

  // Measured before the first paint, and again if the window changes size while it shows.
  useLayoutEffect(() => {
    const measure = () => setBox(contentBox());
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, []);

  if (!box) return null;
  return (
    <div className={css.clip} style={box} data-route-loader={phase}>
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
          Loading {title}
        </p>
      </div>
    </div>
  );
}
