// Source: https://motion-primitives.com/c/toolbar-dynamic.json | Licence: MIT (ibelick/motion-primitives) | Installed: 2026-12-06 | Local change: the click-outside hook (registry file hooks/useClickOutside.tsx) is inlined as one pointerdown effect; the transition object is `as const` so it type-checks under TS 6. Local change: restyled as the article dock (#54).
'use client';
import { useEffect, useRef, type ReactNode } from 'react';
import { motion, MotionConfig, useReducedMotion, type HTMLMotionProps } from 'motion/react';
import { clsx } from 'clsx';
import { DUR, EASE } from '../../../motion/tokens';

/** 4 buttons of 44px + 3 gaps of 4px + 2 x 8px padding + 2px border: the width of a closed row of four. */
const CLOSED_WIDTH = 206;
/** The open pill: 20rem, or the window less a 20px gutter each side. */
const openWidth = () => (typeof window === 'undefined' ? 320 : Math.min(320, window.innerWidth - 40));

export interface ToolbarDynamicProps extends Omit<HTMLMotionProps<'div'>, 'children' | 'ref'> {
  open: boolean;
  /** A mouse or touch press outside the pill. */
  onClickOutside: () => void;
  /** The closed row: the buttons, always shown at the bottom of the pill. */
  children: ReactNode;
  /** The panel above the row: out of the tab order and zero tall while the pill is closed. */
  panel: ReactNode;
}

// The demo morphs width with a spring; the dock morphs width and height on one curve in --dur-reflow (INV-3). The
// reduced-motion setting of MotionConfig only stops transforms, so width and height snap through `useReducedMotion`.
export default function ToolbarDynamic({
  open,
  onClickOutside,
  children,
  panel,
  className,
  ...rest
}: ToolbarDynamicProps) {
  const ref = useRef<HTMLDivElement>(null);
  const reduced = useReducedMotion();
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      if (!ref.current?.contains(e.target as Node)) onClickOutside();
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [onClickOutside]);

  return (
    <MotionConfig
      reducedMotion="user"
      transition={reduced ? { duration: 0 } : { duration: DUR.reflow / 1000, ease: EASE }}
    >
      <motion.div
        ref={ref}
        initial={false}
        animate={{ width: open ? openWidth() : CLOSED_WIDTH }}
        className={clsx('overflow-hidden rounded-xl border border-dock-line bg-dock shadow-dock', className)}
        {...rest}
      >
        <motion.div
          data-dock-panel
          initial={false}
          animate={{ height: open ? 'auto' : 0 }}
          inert={!open}
          className="overflow-hidden"
        >
          {panel}
        </motion.div>
        <div className="flex justify-between gap-1 p-2">{children}</div>
      </motion.div>
    </MotionConfig>
  );
}
