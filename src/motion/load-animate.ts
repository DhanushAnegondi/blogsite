// Motion's `animate` (AD-7) for the shell's tooltip and press lens, loaded by import() so it stays out of every page's
// first-load JS (AD-11, issue 160). The load starts when the browser is idle or on the first pointer or focus event,
// whichever comes first, so it is in hand before the first hover or press in practice. Callers that run before it
// arrives pick their own fallback: the tooltip jumps (as under reduced motion), the press lens waits for the promise.
import type { animate as Animate } from './animate';

export type AnimateFn = typeof Animate;

let loaded: AnimateFn | null = null;
let loading: Promise<AnimateFn> | null = null;

/** Cached: every caller shares one import(). A failed load is forgotten, so the next trigger tries again. */
export function loadMotion(): Promise<AnimateFn> {
  loading ??= import('./animate').then(
    (m) => (loaded = m.animate),
    (error: unknown) => {
      loading = null;
      throw error;
    },
  );
  return loading;
}

/** `animate` once the import has resolved, else null. */
export function loadedAnimate(): AnimateFn | null {
  return loaded;
}

const TRIGGERS = ['pointerover', 'focusin', 'pointerdown'] as const;
let armed = false;

/** Starts the load at idle time or on the first pointer/focus event. Safe to call from every mount; arms once. */
export function preloadMotion(): void {
  if (armed || loaded) return;
  armed = true;
  let cancelIdle = () => {};
  const start = () => {
    for (const type of TRIGGERS) document.removeEventListener(type, start, true);
    cancelIdle();
    loadMotion().catch(() => {
      armed = false; // offline or a failed chunk: a later mount arms again; until then components fall back
    });
  };
  for (const type of TRIGGERS) document.addEventListener(type, start, { capture: true, passive: true });
  if (window.requestIdleCallback) {
    const id = window.requestIdleCallback(start, { timeout: 2000 });
    cancelIdle = () => window.cancelIdleCallback(id);
  } else {
    const id = window.setTimeout(start, 200); // Safari has no requestIdleCallback
    cancelIdle = () => window.clearTimeout(id);
  }
}
