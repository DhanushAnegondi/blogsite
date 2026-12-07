// Source: https://raw.githubusercontent.com/Ashutoshx7/VengeanceUI/main/public/r/cursor-card.json | Licence: MIT (Ashutoshx7/VengeanceUI) | Installed: 2026-12-06 | Local change: imports motion/react (pinned motion 14.14.0) instead of framer-motion, and cn from @/lib/cn (the project helper, was @/lib/utils); one eslint-disable comment on the mount effect (react-hooks/set-state-in-effect).
// Local change: restyled as the concept slip (#57): the card only (the term, its state and its position live in article/concept.tsx), term + summary + source + Read more, site tokens, opacity-only fade on the one EASE, no image, no portal, no spring.
"use client";

import type { MouseEvent, Ref } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { DUR, EASE } from "../../../motion/tokens";

export interface CursorCardProps {
  id: string;
  summaryId: string;
  term: string;
  summary: string;
  source: string;
  /** An article anchor or inspect-block id; pinned cards only show Read more when it is set. */
  more?: string;
  open: boolean;
  pinned: boolean;
  /** Where the card goes (CSS px from its containing block's origin): set by article/concept.tsx. */
  x: number;
  y: number;
  onReadMore: (e: MouseEvent<HTMLAnchorElement>) => void;
  ref?: Ref<HTMLSpanElement>;
}

/** Hover cards are fixed at the pointer and never take it; a pinned card is absolute under the term, so it scrolls with the text. */
export function CursorCard({ id, summaryId, term, summary, source, more, open, pinned, x, y, onReadMore, ref }: CursorCardProps) {
  const reduced = useReducedMotion();
  const transition = { duration: reduced ? 0 : DUR.colour / 1000, ease: EASE };

  return (
    <AnimatePresence>
      {open && (
        <motion.span
          ref={ref}
          id={id}
          data-concept-card=""
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={transition}
          style={{ position: pinned ? "absolute" : "fixed", top: 0, left: 0, transform: `translate(${x}px, ${y}px)` }}
          className={`z-50 block w-72 max-w-[calc(100vw-32px)] rounded-[12px] border border-gray-4 bg-gray-1 p-3.5 text-left font-normal${pinned ? "" : " pointer-events-none"}`}
        >
          <span data-concept-term="" className="block text-ui font-medium text-gray-12">
            {term}
          </span>
          <span id={summaryId} data-concept-summary="" className="mt-1 line-clamp-3 text-[14px] leading-[22px] tracking-[-0.006em] text-gray-11">
            {summary}
          </span>
          <span data-concept-source="" className="mt-2 block break-words text-small text-gray-10">
            {source}
          </span>
          {pinned && more ? (
            <a href={`#${more}`} onClick={onReadMore} className="-mb-3.5 mt-1 flex min-h-11 items-center text-ui text-gray-12 underline decoration-gray-8 decoration-[1.5px] underline-offset-[3px] hover:decoration-gray-12">
              Read more
            </a>
          ) : null}
        </motion.span>
      )}
    </AnimatePresence>
  );
}

export default CursorCard;
