// Route loader timing (EXPERIENCE.md "Route loading", #38): pure, so every edge is unit-tested. The component feeds it
// `start` (a navigation began), `ready` (the new route committed) and `tick` (a deadline passed) and renders the phase.
// idle -> waiting (300ms gate) -> shown (180ms minimum hold) -> exiting (150ms wipe) -> idle.
import { DUR } from '../../../motion/tokens';
import type { StickerId } from '../sticker';

/** Doherty threshold: a navigation ready before this never renders the loader. */
export const GATE_MS = 300;
/** Once shown, the loader stays at least this long so it never flickers. */
export const HOLD_MS = DUR.plate;
/** The exit wipe; 0 under reduced motion (instant hide). */
export const EXIT_MS = DUR.colour;
/** One sticker is dealt per beat. */
export const DEAL_MS = DUR.reflow;
/** A navigation that never commits (aborted, prevented by another handler) still ends the loader. */
export const CAP_MS = 10_000;

export type LoaderState =
  | { phase: 'idle' }
  | { phase: 'waiting'; startedAt: number }
  | { phase: 'shown'; startedAt: number; shownAt: number; readyAt: number | null }
  | { phase: 'exiting'; exitAt: number; exitMs: number; queued: number | null };

export type LoaderEvent = { type: 'start' | 'ready' | 'tick'; at: number };

export const IDLE: LoaderState = { phase: 'idle' };

function leave(at: number, exitMs: number): LoaderState {
  return exitMs > 0 ? { phase: 'exiting', exitAt: at, exitMs, queued: null } : IDLE;
}

/** `exitMs` is read by the caller at event time (reduced motion can change while the page is open). */
export function step(s: LoaderState, e: LoaderEvent, exitMs: number = EXIT_MS): LoaderState {
  switch (s.phase) {
    case 'idle':
      return e.type === 'start' ? { phase: 'waiting', startedAt: e.at } : s;
    case 'waiting':
      if (e.type === 'ready') return IDLE;
      if (e.type === 'tick' && e.at >= s.startedAt + GATE_MS) {
        return { phase: 'shown', startedAt: s.startedAt, shownAt: e.at, readyAt: null };
      }
      return s; // a second click keeps the first start: the reader has waited since then
    case 'shown': {
      if (e.type === 'start') return { ...s, startedAt: e.at, readyAt: null };
      const readyAt = e.type === 'ready' ? e.at : s.readyAt;
      const held = e.at >= s.shownAt + HOLD_MS;
      if ((readyAt !== null && held) || e.at >= s.startedAt + CAP_MS) return leave(e.at, exitMs);
      return readyAt === s.readyAt ? s : { ...s, readyAt };
    }
    case 'exiting':
      if (e.type === 'start') return s.queued === null ? { ...s, queued: e.at } : s;
      if (e.type === 'ready') return s.queued === null ? s : { ...s, queued: null };
      if (e.at < s.exitAt + s.exitMs) return s;
      return s.queued === null ? IDLE : { phase: 'waiting', startedAt: s.queued };
  }
}

/** When the next `tick` is due, or null when nothing is scheduled. */
export function deadline(s: LoaderState): number | null {
  switch (s.phase) {
    case 'idle':
      return null;
    case 'waiting':
      return s.startedAt + GATE_MS;
    case 'shown':
      return s.readyAt === null ? s.startedAt + CAP_MS : Math.max(s.shownAt + HOLD_MS, s.readyAt);
    case 'exiting':
      return s.exitAt + s.exitMs;
  }
}

/** Paths that are files the browser downloads or shows itself, never an App Router route. */
const FILE = /\.(xml|json|txt|pdf|zip|csv|rss|atom|ico|png|jpe?g|gif|webp|avif|svg|mp4|webm|mp3)$/i;

/** A click on a link, as plain data: `href` is the anchor's resolved URL, `origin`/`pathname` the current page's. */
export type NavClick = {
  href: string;
  button: number;
  modified: boolean;
  target: string;
  download: boolean;
  origin: string;
  pathname: string;
};

/**
 * The pathname a click navigates to in this app, or null when it is not a route change: other buttons, modifier keys,
 * new tabs, downloads, other origins, files (a known extension; a slug like `python-3.12` is a route), and same-path
 * links (hash jumps belong to smooth-scroll.tsx). A change of search alone is left out too: the route commit is heard
 * by pathname, so it could never end.
 */
export function navTarget(c: NavClick): string | null {
  if (c.button !== 0 || c.modified || c.download || (c.target && c.target !== '_self')) return null;
  let url: URL;
  try {
    url = new URL(c.href);
  } catch {
    return null;
  }
  if (url.origin !== c.origin || url.pathname === c.pathname) return null;
  if (FILE.test(url.pathname)) return null;
  return url.pathname;
}

/**
 * "Loading {route title}": "/" is always Writing (the wordmark links there too), else the exact title when the link
 * carries one (any length, like an article title), else its one-line label when it has one, else the last path segment.
 */
export function routeTitle(pathname: string, label?: string | null, exact?: string | null): string {
  if (pathname === '/') return 'Writing';
  if (exact?.trim()) return exact.trim();
  const text = label?.trim() ?? '';
  if (text && !text.includes('\n') && text.length <= 60) return text;
  const last = pathname.split('/').filter(Boolean).at(-1) ?? '';
  let words: string;
  try {
    words = decodeURIComponent(last);
  } catch {
    words = last;
  }
  words = words.replace(/[-_]+/g, ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The title for a clicked link: its `data-route-title` (index rows carry the article title, their visible text is
 *  year, title and date), else its aria-label, else its visible text. */
export function linkTitle(pathname: string, link: Pick<HTMLElement, 'getAttribute' | 'innerText'>): string {
  return routeTitle(pathname, link.getAttribute('aria-label') || link.innerText, link.getAttribute('data-route-title'));
}

/** The fixed deal order (EXPERIENCE.md#stickers: "3 from a fixed order"); each showing moves on by 3. */
export const PILE_ORDER: readonly StickerId[] = [
  'hello',
  'zoom',
  'wow',
  'nice',
  'yay',
  'bloom',
  'sweet',
  'gogo',
  'move-it',
  'click-go',
];

export function pileFor(showing: number): StickerId[] {
  return [0, 1, 2].map((i) => PILE_ORDER[(showing * 3 + i) % PILE_ORDER.length]);
}
