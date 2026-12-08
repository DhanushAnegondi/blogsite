'use client';

import { useEffect, useRef } from 'react';
import { type ScrollRuntime, whenScrollMotion } from '../../motion/scroll';

export interface ProgressBarProps {
  /** CSS selector of the element whose scroll the bar shows: the article body (`[data-article-body]`). */
  target: string;
}

/**
 * Shows the scroll position through the article body as `scaleX` on `bar`, 0 where the body's top reaches the top of
 * the viewport, 1 where its bottom reaches the bottom (E02-REQ-08). One ScrollTrigger owns it (AD-19), and `onUpdate`
 * writes the progress with `gsap.set`: no tween exists, so there is no lag to switch off under reduced motion, and
 * the same code serves both preferences. A body that changes height (an inspect block opening, an image arriving)
 * gets the one trigger refreshed. Returns the cleanup.
 */
export function followScroll({ gsap, ScrollTrigger }: ScrollRuntime, bar: HTMLElement | null, body: Element | null): () => void {
  if (!bar || !body) return () => {};
  const show = () => void gsap.set(bar, { scaleX: trigger.progress });
  const trigger = ScrollTrigger.create({
    trigger: body,
    start: 'top top',
    end: 'bottom bottom',
    scrub: true,
    onUpdate: (self) => void gsap.set(bar, { scaleX: self.progress }),
  });
  show(); // a restored scroll position shows at once
  const watch = new ResizeObserver(() => {
    trigger.refresh();
    show();
  });
  watch.observe(body);
  return () => {
    watch.disconnect();
    trigger.kill();
  };
}

/**
 * The 3.5px reading-progress bar (docs/references/sourcetms.md: fixed at the very top, track hairline at 30%, fill text
 * at 70%). The only fixed full-width element on the page. The fill starts at `scaleX(0)` in the server HTML and moves by
 * transform only; before the motion runtime loads (or if it never does, INV-11) it simply stays empty.
 */
export default function ProgressBar({ target }: ProgressBarProps) {
  const fill = useRef<HTMLSpanElement>(null);
  useEffect(() => whenScrollMotion((runtime) => followScroll(runtime, fill.current, document.querySelector(target))), [target]);
  return (
    <div aria-hidden="true" className="pointer-events-none fixed inset-x-0 top-0 z-30 h-[3.5px] bg-hairline/30 print:hidden">
      <span ref={fill} data-progress-bar className="block h-full w-full origin-left bg-text/70" style={{ transform: 'scaleX(0)' }} />
    </div>
  );
}
