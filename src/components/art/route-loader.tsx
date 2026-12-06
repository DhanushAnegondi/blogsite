'use client';

// The route loader (#38, EXPERIENCE.md "Route loading"), mounted once in the root layout (AD-17). This part stays tiny
// and holds no UI: it hears a navigation start (a same-origin link click, Back/Forward) and its end (the pathname
// commit), runs the timing in loader/timing.ts, and only past the 300ms gate renders the panel, which loads by
// dynamic import (E05-REQ-21) and is fetched ahead on idle so it is there when needed.
import { usePathname } from 'next/navigation';
import { type ComponentType, useEffect, useReducer, useRef, useState } from 'react';
import { prefersReducedMotion } from '../../motion/reduced';
import type { LoaderPanelProps } from './loader/panel';
import { deadline, EXIT_MS, IDLE, type LoaderEvent, type LoaderState, navTarget, pileFor, routeTitle, step } from './loader/timing';

export interface RouteLoaderProps {
  /** Overrides the title in "Loading {routeTitle}"; by default it comes from the clicked link or the path. */
  routeTitle?: string;
}

// A plain import(), not next/dynamic or React.lazy: a lazy component suspends on its first render, and React then
// holds the reveal for up to 300ms (its Suspense throttle), which pushed the first showing to about 600ms.
const loadPanel = () => import('./loader/panel').then((m) => m.default);

type Action = LoaderEvent & { exitMs: number; title?: string };
type State = { loader: LoaderState; title: string; showings: number };

/** The timing step, plus the title of the latest start and a count of showings (each one deals the next pile). */
function reduce(s: State, a: Action): State {
  const loader = step(s.loader, a, a.exitMs);
  const title = a.title ?? s.title;
  if (loader === s.loader && title === s.title) return s;
  const shows = loader.phase === 'shown' && s.loader.phase !== 'shown' ? s.showings + 1 : s.showings;
  return { loader, title, showings: shows };
}

const event = (type: LoaderEvent['type'], at = performance.now(), title?: string): Action => ({
  type,
  at,
  title,
  exitMs: prefersReducedMotion() ? 0 : EXIT_MS,
});

/** Fetch a pile's 64px stickers with the same srcset the Sticker uses (about 5 KB at 1x), so they are cached. */
function warmStickers(showing: number) {
  for (const id of pileFor(showing)) {
    const img = new Image();
    img.srcset = `/stickers/${id}-64@1x.webp 1x, /stickers/${id}-64@2x.webp 2x`;
  }
}

/** Run once the page is idle; returns the cancel. */
function whenIdle(run: () => void): () => void {
  if (window.requestIdleCallback) {
    const id = window.requestIdleCallback(run);
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(run, 2000);
  return () => window.clearTimeout(id);
}

export default function RouteLoader({ routeTitle: titleOverride }: RouteLoaderProps) {
  const [state, dispatch] = useReducer(reduce, { loader: IDLE, title: '', showings: 0 });
  const { loader, title, showings } = state;
  const pathname = usePathname();
  const committed = useRef(pathname);
  const [Panel, setPanel] = useState<ComponentType<LoaderPanelProps> | null>(null);

  // The new route committed: the navigation is over (a no-op while idle, so the first render costs nothing).
  useEffect(() => {
    committed.current = pathname;
    dispatch(event('ready'));
  }, [pathname]);

  useEffect(() => {
    // A failed chunk (offline, a new deploy) only means no loader this time; the next click tries again.
    const load = () => void loadPanel().then((C) => setPanel(() => C), () => {});
    const begin = (path: string, label: string | null) => {
      load();
      dispatch(event('start', performance.now(), routeTitle(path, label)));
    };
    // Capture on window runs before Next's Link handler, so the start time is the click itself.
    const onClick = (e: MouseEvent) => {
      const link = e.target instanceof Element ? e.target.closest('a[href]') : null;
      if (!(link instanceof HTMLAnchorElement)) return;
      const path = navTarget({
        href: link.href,
        button: e.button,
        modified: e.metaKey || e.ctrlKey || e.shiftKey || e.altKey,
        target: link.target,
        download: link.hasAttribute('download'),
        origin: location.origin,
        pathname: location.pathname,
      });
      if (path) begin(path, link.getAttribute('aria-label') || link.innerText);
    };
    // Back/Forward: the URL has already changed. If the route is already on screen there is nothing to wait for.
    const onPop = () => {
      if (location.pathname !== committed.current) begin(location.pathname, null);
    };
    // A plain <a> does a full load; if Back restores this page from the back-forward cache, that navigation is over.
    const onShow = (e: PageTransitionEvent) => {
      if (e.persisted) dispatch(event('ready'));
    };
    const cancelIdle = whenIdle(load);
    window.addEventListener('click', onClick, true);
    window.addEventListener('popstate', onPop);
    window.addEventListener('pageshow', onShow);
    return () => {
      window.removeEventListener('click', onClick, true);
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('pageshow', onShow);
      cancelIdle();
    };
  }, []);

  // The next showing's pile is fetched ahead: on idle after the first load, then as each showing starts. Fetched at
  // the click instead, a slow network (the very case the loader is for) would leave the pile empty.
  useEffect(() => whenIdle(() => warmStickers(showings)), [showings]);

  // One timer, always to the next deadline. Ticks never fire before it, so a phase can never stall on clock jitter.
  useEffect(() => {
    const due = deadline(loader);
    if (due === null) return;
    const timer = window.setTimeout(
      () => dispatch(event('tick', Math.max(performance.now(), due))),
      Math.max(0, due - performance.now()),
    );
    return () => window.clearTimeout(timer);
  }, [loader]);

  if (!Panel || (loader.phase !== 'shown' && loader.phase !== 'exiting')) return null;
  return <Panel phase={loader.phase} title={titleOverride ?? title} pile={pileFor(showings - 1)} />;
}
