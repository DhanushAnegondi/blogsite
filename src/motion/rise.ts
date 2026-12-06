// Rows that enter after first paint rise into place (E01-REQ-15, AD-19). Timings: docs/components/in-view.md "our spec".
// ScrollTrigger only, through whenScrollMotion (#115), so gsap stays off the first paint and every tween reverts on
// unmount. Server HTML is the end state: only rows entirely below the fold when the runtime starts get a from state,
// so rows visible at first paint (and the LCP element) never animate and nothing shifts (transform and opacity only).
import { SITE_EASE } from './ease';
import { whenScrollMotion, type ScrollMotionSetup } from './scroll';
import { DUR } from './tokens';

export const RISE = {
  y: 24,
  duration: DUR.reflow / 1000,
  ease: SITE_EASE,
  stagger: 0.04,
  /** A jump that brings a screenful in at once (End key, anchor) staggers the first ten rows; the rest follow together. */
  staggered: 10,
  /** The row's box, still 24px low, is 48px inside the bottom edge. clamp() keeps a row near the page end reachable. */
  start: 'clamp(top bottom-=48)',
} as const;

const END_STATE = 'opacity,transform';

/** Rows that rose, were scrolled past or took focus. A later setup (live motion switch, re-registered row) skips them. */
const risen = new WeakSet<HTMLElement>();

const partition = <T>(items: T[], test: (item: T) => boolean): [T[], T[]] => [
  items.filter(test),
  items.filter((item) => !test(item)),
];

/** The setup for one group of rows, a pure function of the runtime so a test can hand it stand-ins. */
export function riseRows(
  runtime: Parameters<ScrollMotionSetup>[0],
  rows: HTMLElement[],
): ReturnType<ScrollMotionSetup> {
  const { gsap, ScrollTrigger, reduced } = runtime;
  if (reduced) {
    gsap.set(rows, { clearProps: END_STATE });
    return;
  }
  const below = rows.filter((el) => !risen.has(el) && el.getBoundingClientRect().top >= globalThis.innerHeight);
  if (below.length === 0) return;
  // Keyboard focus on a row still hidden shows it in the same frame, before the scroll that follows brings it in. The
  // listener goes once the row is shown, so a later press (press lens scale) is never cleared by it.
  const reveal = (event: Event) => {
    const el = event.currentTarget as HTMLElement;
    done(el);
    gsap.killTweensOf(el);
    gsap.set(el, { clearProps: END_STATE });
  };
  const done = (el: HTMLElement) => {
    risen.add(el);
    el.removeEventListener('focusin', reveal);
  };
  for (const el of below) el.addEventListener('focusin', reveal);
  gsap.set(below, { opacity: 0, y: RISE.y });
  ScrollTrigger.batch(below, {
    start: RISE.start,
    once: true,
    onEnter: (batch) => {
      const fresh = (batch as HTMLElement[]).filter((el) => !risen.has(el));
      fresh.forEach(done);
      // Rows a jump scrolled past are never seen rising: they take their end state and do not hold up the visible ones.
      const [rising, passed] = partition(fresh, (el) => el.getBoundingClientRect().bottom > 0);
      if (passed.length) gsap.set(passed, { clearProps: END_STATE });
      if (rising.length === 0) return;
      gsap.to(rising, {
        opacity: 1,
        y: 0,
        duration: RISE.duration,
        ease: RISE.ease,
        delay: (i: number) => Math.min(i, RISE.staggered - 1) * RISE.stagger,
        clearProps: END_STATE,
      });
    },
  });
  return () => {
    for (const el of below) el.removeEventListener('focusin', reveal);
  };
}

// Rows mount in one commit; a microtask later they become one batch, so the stagger runs across them in DOM order.
type Group = { rows: Set<HTMLElement>; stop: () => void };
let pending = new Set<HTMLElement>();
const groups = new WeakMap<HTMLElement, Group>();

function flush() {
  if (pending.size === 0) return;
  const rows = pending;
  pending = new Set();
  const group: Group = {
    rows,
    stop: whenScrollMotion((runtime) => riseRows(runtime, [...rows])),
  };
  for (const el of rows) groups.set(el, group);
}

/** Add `el` to the next batch. Returns the remover; the last row to leave a group reverts its motion. */
export function registerRise(el: HTMLElement): () => void {
  if (pending.size === 0) queueMicrotask(flush);
  pending.add(el);
  return () => {
    if (pending.delete(el)) return;
    const group = groups.get(el);
    if (!group) return;
    groups.delete(el);
    group.rows.delete(el);
    if (group.rows.size === 0) group.stop();
  };
}

/** A ref callback (React 19 runs the returned remover on unmount); one stable function, so rows never re-register. */
const riseRef = (el: HTMLElement | null) => (el ? registerRise(el) : undefined);

/** `<div ref={useRiseOnEnter()}>`: the element rises into place when it first enters the viewport after first paint. */
export function useRiseOnEnter(): typeof riseRef {
  return riseRef;
}
