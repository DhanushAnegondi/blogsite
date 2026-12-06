// Spawn rules of the Image trail (EXPERIENCE.md#7-image-trail), pure so Vitest can reach them. No React, no motion.

export const TRAIL = {
  /** One sticker per this many px of pointer travel. */
  threshold: 80,
  /** Least ms between two stickers, however far the pointer jumped (the demo's measured gate). */
  minDelay: 50,
  maxItems: 3,
  /** Time from spawn to the start of the fade. */
  holdMs: 400,
  fadeMs: 400,
  /** Fade-in: the plate duration of the site set (150/180/400). */
  enterMs: 180,
} as const;

export interface Point {
  x: number;
  y: number;
}

/** The first move only sets the anchor (`last` is null). Later: far enough from the last sticker AND late enough. */
export function shouldSpawn(last: Point | null, at: Point, lastSpawnAt: number, now: number): boolean {
  if (!last) return false;
  return Math.hypot(at.x - last.x, at.y - last.y) >= TRAIL.threshold && now - lastSpawnAt >= TRAIL.minDelay;
}

/** The newest `max` items: the oldest one leaves when a new one arrives. */
export function keepNewest<T>(items: readonly T[], max: number = TRAIL.maxItems): T[] {
  return items.slice(Math.max(0, items.length - max));
}

// Anything a reader reads, clicks or navigates by: text blocks, links and controls, landmarks (rail, top bar, preview
// pane, footer), list rows, media, and anything marked `data-no-trail`. The ticket's files do not include the rows or
// the rail, so the stop zones are read from what they are, with `data-no-trail` as the opt-in for later pages.
const BLOCKED = [
  '[data-no-trail]',
  '[data-index-row]',
  'a',
  'button',
  'input',
  'textarea',
  'select',
  'label',
  'summary',
  'details',
  'dialog',
  '[role]',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'li',
  'ul',
  'ol',
  'dl',
  'blockquote',
  'pre',
  'code',
  'table',
  'form',
  'figure',
  'article',
  'nav',
  'aside',
  'header',
  'footer',
  'img',
  'svg',
  'video',
  'canvas',
].join(',');

/** True when the element under the pointer is bare page: no text of its own, and not inside any BLOCKED element. */
export function isEmptyArea(el: Element | null): boolean {
  if (!el || el.closest(BLOCKED)) return false;
  for (const node of Array.from(el.childNodes)) {
    if (node.nodeType === 3 && node.textContent?.trim()) return false;
  }
  return true;
}
