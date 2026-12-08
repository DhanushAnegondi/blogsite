'use client';

import dynamic from 'next/dynamic';
import { useEffect, useId, useRef, useState, type FocusEvent, type MouseEvent, type PointerEvent, type ReactNode } from 'react';
import { scrollToId } from '../../motion/scroll';

// motion/react is 30 KB gzip: the card loads after hydration (the same chunk the dock's pill uses), so the article's first load stays under 180 KB (AD-11, #54).
const CursorCard = dynamic(() => import('../vendor/vengenceui/cursor-card'), { ssr: false });

type Rect = { left: number; top: number; right: number; bottom: number };
type Point = { x: number; y: number };
type Size = { w: number; h: number };

const OFFSET = 16; // EXPERIENCE#concept-cards: the card follows 16px right and below the pointer
const GAP = 8; // clear space between the card and the term's line
const GUTTER = 16; // pinned card keeps this far from the viewport sides (288 + 2 x 16 = 320)
const SLIP: Size = { w: 288, h: 150 }; // the first-frame guess; the real size replaces it before paint

const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(n, hi));

/** Hover: 16px right and below the pointer (left of it at the right edge), never over the term's line rects; flips above them at the bottom. */
export function hoverPosition(pointer: Point, rects: readonly Rect[], size: Size, view: Size): Point {
  const first = rects[0];
  const last = rects[rects.length - 1];
  let x = pointer.x + OFFSET;
  if (x + size.w > view.w - GAP) x = pointer.x - OFFSET - size.w;
  let y = Math.max(pointer.y + OFFSET, last.bottom + GAP);
  if (y + size.h > view.h - GAP) y = Math.min(pointer.y - OFFSET, first.top - GAP) - size.h;
  return { x: clamp(x, GAP, view.w - GAP - size.w), y };
}

/** Pinned: GAP under the last line rect, left edge on the term; flips above the first rect only when the bottom has no room. */
export function pinnedPosition(rects: readonly Rect[], size: Size, view: Size): Point {
  const first = rects[0];
  const last = rects[rects.length - 1];
  const below = last.bottom + GAP;
  const y = below + size.h > view.h - GAP && first.top - GAP - size.h >= GAP ? first.top - GAP - size.h : below;
  return { x: clamp(last.left, GUTTER, view.w - GUTTER - size.w), y };
}

type Mode = 'closed' | 'hover' | 'pinned';
// Opening a card closes the one that is open, so there is at most one on the page.
let closeOpen: (() => void) | null = null;

type ConceptProps = { id: string; term: string; summary: string; source: string; more?: string; children?: ReactNode };

/**
 * A concept term (E02-REQ-13): a button that opens its card by mouse hover (follows the pointer), keyboard focus or tap
 * (pins under the term). Esc, a press outside and moving focus away close it. The card is the term's next sibling, inside
 * the paragraph, so Tab goes term, Read more, next text; it is a span, because a block inside a <p> breaks hydration.
 */
export function Concept({ id, term, summary, source, more, children }: ConceptProps) {
  const uid = useId();
  const cardId = `${uid}card`;
  const summaryId = `${uid}summary`;
  const [mode, setMode] = useState<Mode>('closed');
  const wrapRef = useRef<HTMLSpanElement>(null);
  const termRef = useRef<HTMLButtonElement>(null);
  const cardRef = useRef<HTMLSpanElement>(null);
  const pointer = useRef<Point>({ x: 0, y: 0 });
  const [pos, setPos] = useState<Point>({ x: 0, y: 0 });

  // Issue 330: lines are tighter than the 44px hit band, so a trigger on the line under another gives up its upward pad
  // (data-stacked) instead of covering the trigger above. Re-measured whenever the paragraph re-wraps.
  useEffect(() => {
    const b = termRef.current!;
    const sync = () => {
      const mine = [...b.getClientRects()];
      // Trigger boxes are taller than the line pitch by about 0.4em (the 0.2em padding each side), so lines overlap by that much at any font size.
      const tol = parseFloat(getComputedStyle(b).fontSize) * 0.5;
      const stacked = [...document.querySelectorAll('button[data-concept]')].some(
        (o) => o !== b && [...o.getClientRects()].some((q) => mine.some((r) => q.bottom > r.top - 12 && q.bottom <= r.top + tol && q.left < r.right && r.left < q.right)),
      );
      b.toggleAttribute('data-stacked', stacked);
    };
    const ro = new ResizeObserver(sync);
    ro.observe(b.closest('p') ?? b);
    return () => ro.disconnect();
  }, []);

  // Viewport coordinates for the card (fixed under hover; pinned is absolute inside the wrapper, so they become offsets from it).
  const place = (state: Mode) => {
    const term = termRef.current;
    const wrap = wrapRef.current;
    if (!term || !wrap || state === 'closed') return;
    const card = cardRef.current;
    const size = card ? { w: card.offsetWidth, h: card.offsetHeight } : SLIP;
    const view = { w: document.documentElement.clientWidth, h: window.innerHeight };
    const rects = [...term.getClientRects()];
    const next =
      state === 'hover'
        ? hoverPosition(pointer.current, rects, size, view)
        : (({ x, y }, o) => ({ x: x - o.left, y: y - o.top }))(pinnedPosition(rects, size, view), wrap.getBoundingClientRect());
    setPos((cur) => (cur.x === next.x && cur.y === next.y ? cur : next));
  };
  // The card reports itself after it mounts (and again when the mode changes): its real size replaces the first-frame guess before paint.
  const takeCard = (el: HTMLSpanElement | null) => {
    cardRef.current = el;
    if (el) place(mode);
  };

  useEffect(() => {
    if (mode === 'closed') return;
    closeOpen?.();
    const close = () => setMode('closed');
    closeOpen = close;
    return () => {
      if (closeOpen === close) closeOpen = null;
    };
  }, [mode]);

  useEffect(() => {
    if (mode === 'closed') return;
    const onResize = () => place(mode);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  });

  useEffect(() => {
    if (mode !== 'pinned') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMode('closed');
      termRef.current?.focus({ preventScroll: true });
    };
    const onPress = (e: Event) => {
      if (!wrapRef.current?.contains(e.target as Node)) setMode('closed');
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPress);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPress);
    };
  }, [mode]);

  const pin = () => {
    place('pinned');
    setMode('pinned');
  };
  const onPointerEnter = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || mode !== 'closed') return;
    pointer.current = { x: e.clientX, y: e.clientY };
    place('hover'); // seeded before the card mounts: no flash at 0,0 (docs/components/cursor-card.md)
    setMode('hover');
  };
  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || mode !== 'hover') return;
    pointer.current = { x: e.clientX, y: e.clientY };
    place('hover');
  };
  const onPointerLeave = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && mode === 'hover') setMode('closed');
  };
  // A tap or a mouse click also focuses the button, but only keyboard focus matches :focus-visible; the click is the one pointer toggle.
  // Focus coming back from Read more (Esc, Shift+Tab) is not an arrival: it must not pin the card Esc just closed (issue 208).
  const onFocus = (e: FocusEvent<HTMLButtonElement>) => {
    if (wrapRef.current?.contains(e.relatedTarget as Node | null)) return;
    if (e.currentTarget.matches(':focus-visible')) pin();
  };
  const onBlur = (e: FocusEvent) => {
    if (!wrapRef.current?.contains(e.relatedTarget as Node | null)) setMode((m) => (m === 'pinned' ? 'closed' : m));
  };
  const onReadMore = (e: MouseEvent<HTMLAnchorElement>) => {
    e.preventDefault();
    setMode('closed');
    if (!more || !scrollToId(more)) return;
    // Focus follows the jump so the next Tab continues from the anchor; the term would re-pin the card (issue 208), a target that scrollToId already focused (a details summary) stays.
    const t = document.getElementById(more);
    if (t && !t.contains(document.activeElement)) {
      if (!t.hasAttribute('tabindex')) t.tabIndex = -1;
      t.focus({ preventScroll: true });
    }
  };

  return (
    <span ref={wrapRef} className="relative" onBlur={onBlur}>
      {/* The pseudo-element pads the hit area to 44px (+-5px around the 35px line box) without moving the text (issue 246); a stacked trigger keeps no pad above (issue 330). */}
      <button
        ref={termRef}
        type="button"
        data-concept={id}
        aria-expanded={mode === 'pinned'}
        aria-controls={cardId}
        aria-describedby={mode === 'closed' ? undefined : summaryId}
        onPointerEnter={onPointerEnter}
        onPointerMove={onPointerMove}
        onPointerLeave={onPointerLeave}
        onFocus={onFocus}
        onClick={() => (mode === 'pinned' ? setMode('closed') : pin())}
        className="relative -mx-[0.35em] -my-[0.2em] cursor-pointer rounded-[4px] bg-transparent px-[0.35em] py-[0.2em] text-left text-gray-12 underline decoration-gray-8 decoration-dotted decoration-[1.5px] underline-offset-[3px] transition-colors duration-(--dur-colour) hover:bg-gray-3 focus-visible:bg-gray-3 after:absolute after:inset-x-0 after:-inset-y-[5px] data-[stacked]:after:top-0"
      >
        {children}
      </button>
      <CursorCard ref={takeCard} id={cardId} summaryId={summaryId} term={term} summary={summary} source={source} more={more} open={mode !== 'closed'} pinned={mode === 'pinned'} x={pos.x} y={pos.y} onReadMore={onReadMore} />
    </span>
  );
}
