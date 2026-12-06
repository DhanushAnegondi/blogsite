// Scroll contracts (AD-19). Later stories call only these, never Lenis or a `window` scroll listener:
// - scrollToId(id, { immediate? }): in-page jumps. Lenis when it runs, native `scrollIntoView` otherwise; both land at
//   the target's `scroll-margin-top` (--anchor-offset, app/globals.css). The hash updates with pushState. Returns false
//   when no element has that id.
// - lockScroll() / unlockScroll(): reference-counted, for overlays (palette, menu sheet, dock list). Lenis stopped (when
//   it runs) and `overflow: hidden` on html in both modes: lenis.css uses `overflow: clip`, which ignores
//   `scrollbar-gutter: stable` (app/globals.css), so the inline value is what keeps the page from shifting sideways.
//   Mark the overlay's own scroll box `data-lenis-prevent`.
// - onScrollStart(cb): the only way a component hears that the page started to scroll (ScrollTrigger's `scrollStart`
//   event; works under Lenis and native scroll). No component adds its own `scroll` listener.
// - whenScrollMotion(setup): every ScrollTrigger animation. Waits for the runtime, then runs
//   `setup({ gsap, ScrollTrigger, reduced })` inside `gsap.matchMedia()`, once per motion-preference branch. With
//   `reduced: true` setup must `gsap.set` the end state, no tween. Return a cleanup if needed; the returned disposer
//   reverts everything. Server HTML is the end state, so a runtime that never loads leaves a readable page.
// Type-only imports: gsap and lenis load in smooth-scroll.tsx by import() after hydration (AD-11).
import type { gsap as GSAP } from 'gsap';
import type { ScrollTrigger as GSAPScrollTrigger } from 'gsap/ScrollTrigger';
import type Lenis from 'lenis';
import { REDUCED_MOTION_QUERY } from './reduced';

export const MOTION_OK_QUERY = '(prefers-reduced-motion: no-preference)';

export type ScrollRuntime = { gsap: typeof GSAP; ScrollTrigger: typeof GSAPScrollTrigger };
export type ScrollMotionSetup = (runtime: ScrollRuntime & { reduced: boolean }) => void | (() => void);

let lenis: Lenis | null = null;
let locks = 0;
let publishRuntime: (runtime: ScrollRuntime) => void = () => {};
const runtimeReady = new Promise<ScrollRuntime>((resolve) => {
  publishRuntime = resolve;
});

/** Called once by the provider when gsap and ScrollTrigger are loaded and registered. */
export function setScrollRuntime(runtime: ScrollRuntime): void {
  publishRuntime(runtime);
}

export function getLenis(): Lenis | null {
  return lenis;
}

const htmlOverflow = (hidden: boolean) => {
  document.documentElement.style.overflow = hidden ? 'hidden' : '';
};

/** The provider hands Lenis over (or null when it is destroyed); a held lock moves with it. */
export function setLenis(next: Lenis | null): void {
  if (next === lenis) return;
  lenis = next;
  if (locks > 0) next?.stop();
}

export function lockScroll(): void {
  locks += 1;
  if (locks > 1) return;
  lenis?.stop();
  htmlOverflow(true);
}

export function unlockScroll(): void {
  if (locks === 0) return;
  locks -= 1;
  if (locks > 0) return;
  lenis?.start();
  htmlOverflow(false);
}

/** The id the URL hash names, decoded ('' when there is none or it is malformed). */
export function hashId(hash: string = location.hash): string {
  try {
    return decodeURIComponent(hash.slice(1));
  } catch {
    return '';
  }
}

export function scrollToId(id: string, { immediate = false }: { immediate?: boolean } = {}): boolean {
  const el = document.getElementById(id);
  if (!el) return false;
  if (lenis) {
    lenis.resize(); // its limit is re-read up to 250ms after a layout change; a stale one stops the jump short
    lenis.scrollTo(el, { immediate, force: true }); // force: a stopped (locked) Lenis still jumps, like native
  } else el.scrollIntoView({ block: 'start' });
  if (hashId() !== id) history.pushState(null, '', `#${encodeURIComponent(id)}`);
  return true;
}

/** Calls `cb` when the page starts to scroll (wheel, keys, touch, a jump). Returns the disposer. */
export function onScrollStart(cb: () => void): () => void {
  let disposed = false;
  let off = () => {};
  void runtimeReady.then(({ ScrollTrigger }) => {
    if (disposed) return;
    ScrollTrigger.addEventListener('scrollStart', cb);
    off = () => ScrollTrigger.removeEventListener('scrollStart', cb);
  });
  return () => {
    disposed = true;
    off();
  };
}

export function whenScrollMotion(setup: ScrollMotionSetup): () => void {
  let disposed = false;
  let mm: ReturnType<typeof GSAP.matchMedia> | undefined;
  void runtimeReady.then((runtime) => {
    if (disposed) return;
    mm = runtime.gsap.matchMedia();
    mm.add(REDUCED_MOTION_QUERY, () => setup({ ...runtime, reduced: true }));
    mm.add(MOTION_OK_QUERY, () => setup({ ...runtime, reduced: false }));
  });
  return () => {
    disposed = true;
    mm?.revert();
  };
}
