import { useSyncExternalStore } from 'react';

/** The palette shortcut as the search button prints it: the command symbol on Apple platforms, Ctrl elsewhere. */
export function keyHint(platform: string): string {
  return /mac|iphone|ipad|ipod/i.test(platform) ? '\u2318 K' : 'Ctrl K';
}

const noop = () => () => {};

// The server cannot know the platform: it prints Ctrl K and a Mac reader's first client render swaps it in place.
export const useKeyHint = () => keyHint(useSyncExternalStore(noop, () => navigator.platform || navigator.userAgent, () => ''));
