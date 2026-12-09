'use client';

// The rail's and the top bar's search control (E01-REQ-40): last in both. Icon only (issue 177, sourcetms.md 10.3): the name
// "Search" and the shortcut (Paradox of the active user) sit in its tooltip, which pointer hover and keyboard focus
// open; touch has no tooltip and no keyboard, and the button keeps its accessible name. It opens the palette through
// the bus (AD-17); the palette itself is E03. Must sit inside a <TooltipGroup> (the shell mounts one).
import { openPalette } from '../../lib/palette-bus';
import { IconButton } from '../ui/icons';
import { useTooltip } from '../ui/tooltip';
import { useKeyHint } from './key-hint';

export function SearchButton({ className }: { className?: string }) {
  const hint = useKeyHint();
  const { 'aria-label': _label, ...tooltip } = useTooltip({ label: 'Search', shortcut: hint });
  return (
    <IconButton
      {...tooltip}
      icon="search"
      label="Search"
      data-press
      data-search
      aria-keyshortcuts="Control+K Meta+K"
      className={className}
      onClick={() => openPalette()}
    />
  );
}
