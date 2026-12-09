// Source: https://smoothui.dev/r/ai-conversation.json | Licence: MIT (educlopez/smoothui) | Installed: 2026-12-07 | Local change: imports clsx (the project cn helper is gone: no tailwind-merge) (was @/lib/utils; no @ alias in vitest); SmoothButton (smooth-button, needs @base-ui/react) replaced by a native <button type="button"> with variant/size/shape props dropped (the restyle stories own the look); issue 77: the content follow is instant (a smooth follow leaves a new message under the fold and un-pins on its first scroll event), a pinKey change pins whatever isPinned says (a send means "I am at the end"), the scroller takes max-h-[inherit] (h-full under a max-height-only parent resolves to auto and never scrolls); the pill is gray-2 on gray-12 with a gray-6 hairline and no shadow, a 28px pill in a 44px hit area, enters in 180ms on the one curve, and its click focuses the newest entry (the pill unmounts once pinned)
"use client";

import { clsx } from "clsx";
import { EASE } from "../../../motion/tokens";
import { ArrowDown } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import {
  type ReactNode,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

/**
 * How close to the bottom still counts as "at the bottom".
 *
 * Zero would break on fractional scroll heights, and anything large would keep
 * yanking the view down while someone is reading a few lines up.
 */
const BOTTOM_THRESHOLD_PX = 48;

export interface AIConversationProps {
  children: ReactNode;
  className?: string;
  /**
   * Changes whenever content grows — message count, or streamed text length.
   * Used to decide when to follow the bottom.
   */
  contentKey?: string | number;
  /** Changes when the reader sends: pins to the bottom even if they had scrolled up. */
  pinKey?: number;
}

/**
 * Scroll container for a thread.
 *
 * It follows the bottom **only while the reader is already there**. Scrolling up
 * during a stream is an explicit act — the user wants to read something — and
 * dragging them back down is the single most common way chat UIs become
 * unusable. When it stops following, a pill appears to offer the trip back.
 */
const AIConversation = ({
  children,
  className,
  contentKey,
  pinKey,
}: AIConversationProps) => {
  const shouldReduceMotion = useReducedMotion();
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const [isPinned, setIsPinned] = useState(true);

  const measure = useCallback(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    const distance =
      viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight;
    setIsPinned(distance <= BOTTOM_THRESHOLD_PX);
  }, []);

  const scrollToBottom = useCallback((behavior: ScrollBehavior) => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    // Element.scrollTo is missing in jsdom and in a few older engines, and it is
    // not worth throwing over — assigning scrollTop lands in the same place,
    // just without the smoothing.
    if (typeof viewport.scrollTo === "function") {
      viewport.scrollTo({ behavior, top: viewport.scrollHeight });
    } else {
      viewport.scrollTop = viewport.scrollHeight;
    }
    setIsPinned(true);
  }, []);

  // Layout effect, so the jump happens in the same frame the content grew and
  // the reader never sees a flash of the pre-scroll position.
  useLayoutEffect(() => {
    if (isPinned) {
      scrollToBottom("auto");
    }
  }, [contentKey, isPinned, scrollToBottom]);

  useLayoutEffect(() => {
    scrollToBottom("auto");
  }, [pinKey, scrollToBottom]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) {
      return;
    }
    // A resize observer catches content that grows without contentKey changing —
    // an image finishing loading, a details element opening.
    const observer = new ResizeObserver(measure);
    for (const child of Array.from(viewport.children)) {
      observer.observe(child);
    }
    return () => observer.disconnect();
  }, [measure]);

  return (
    <div className={clsx("relative min-h-0 w-full", className)}>
      <div
        className="max-h-[inherit] overflow-y-auto overscroll-contain"
        onScroll={measure}
        ref={viewportRef}
      >
        {children}
      </div>

      <AnimatePresence initial={false}>
        {!isPinned && (
          <motion.div
            animate={{ opacity: 1, scale: 1, y: 0 }}
            className="absolute inset-x-0 bottom-3 mx-auto w-fit"
            exit={
              shouldReduceMotion
                ? { opacity: 0, transition: { duration: 0 } }
                : { opacity: 0, scale: 0.96, y: 8 }
            }
            initial={
              shouldReduceMotion
                ? { opacity: 1, scale: 1, y: 0 }
                : { opacity: 0, scale: 0.96, y: 8 }
            }
            transition={shouldReduceMotion ? { duration: 0 } : { duration: 0.18, ease: EASE }}
          >
            <button
              aria-label="Jump to latest"
              className="grid min-h-[44px] place-items-center"
              onClick={() => {
                scrollToBottom(shouldReduceMotion ? "auto" : "smooth");
                const newest = viewportRef.current?.firstElementChild?.lastElementChild;
                if (newest instanceof HTMLElement) newest.focus({ preventScroll: true });
              }}
              type="button"
            >
              <span className="flex h-[28px] items-center gap-1 rounded-full border border-gray-6 bg-gray-2 pr-3 pl-2.5 text-meta text-gray-12">
                <ArrowDown aria-hidden="true" size={13} />
                Jump to latest
              </span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
};

export default AIConversation;
