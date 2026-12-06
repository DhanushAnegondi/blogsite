'use client';

// The rail's and the top bar's search control (E01-REQ-40): last in both. It prints the shortcut inline (Paradox of
// the active user) and opens the palette through the bus (AD-17); the palette itself is E03. It carries its own visible
// text, so it needs no tooltip. Under 1024px a touch reader has no keyboard: the hint is hidden there.
import { useSyncExternalStore } from 'react';
import { openPalette } from '../../lib/palette-bus';
import { IconButton } from '../ui/icons';
import { keyHint } from './key-hint';

const noop = () => () => {};
const platform = () => navigator.platform || navigator.userAgent;
// The server cannot know the platform: it prints Ctrl K and a Mac reader's first client render swaps it in place.
const onServer = () => '';

export function SearchButton({ className }: { className?: string }) {
  const hint = keyHint(useSyncExternalStore(noop, platform, onServer));
  return (
    <IconButton
      icon="search"
      label="Search"
      data-press
      data-search
      aria-keyshortcuts="Control+K Meta+K"
      className={`w-auto gap-2 px-2.5 text-ui ${className ?? ''}`}
      onClick={() => openPalette()}
    >
      Search
      <kbd data-key-hint className="max-lg:hidden rounded-sm border border-b-2 border-hairline px-1.5 font-sans text-meta text-gray-11">
        {hint}
      </kbd>
    </IconButton>
  );
}
