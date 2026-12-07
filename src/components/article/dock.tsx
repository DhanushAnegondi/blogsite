'use client';

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import dynamic from 'next/dynamic';
import type { Heading } from '../../content/headings';
import { onPaletteOpen } from '../../lib/palette-bus';
import { prefersReducedMotion } from '../../motion/reduced';
import { getLenis, lockScroll, scrollToId, unlockScroll } from '../../motion/scroll';
import { SearchButton } from '../shell/search-button';
import { ThemeToggle } from '../shell/theme-toggle';
import { IconButton } from '../ui/icons';
import { TooltipGroup } from '../ui/tooltip';

// motion/react is 30 KB gzip: the pill loads after hydration, so the article's first load stays under 180 KB (AD-11, #54).
const ToolbarDynamic = dynamic(() => import('../vendor/motion-primitives/toolbar-dynamic'), { ssr: false });

export interface DockProps {
  /** The Article's h2/h3 list from the loader; "In this post" in the dock lists these. */
  headings: readonly Heading[];
}

// The dock is dark in both themes (--dock), so its controls take the dock inks, and the ring is the light ink: the page's
// ring (gray-12) is the dock's own colour in the light theme. `!` because the shared IconButton sets gray-11/12 itself.
const BUTTON =
  'text-dock-ink! hover:text-dock-ink-hover! focus-visible:text-dock-ink-hover! outline-dock-ink-hover disabled:opacity-40';
const ITEM =
  'flex min-h-11 items-center rounded-lg px-3 text-ui text-dock-ink transition-colors duration-(--dur-colour) ease-(--ease) hover:text-dock-ink-hover focus-visible:-outline-offset-2 focus-visible:outline-dock-ink-hover';
const INDENT = { 2: '', 3: 'pl-6' } as const;
/** article-layout.tsx hides the dock slot from this width: the toc takes over there. */
const TOC_WIDTH = '(min-width: 1280px)';

/**
 * The dock under 1280px, holding Top, In this post, Theme and Search (E02-REQ-07/29/30). The layout owns the breakpoint:
 * this renders inside a slot that is hidden from 1280 up. The list holds a scroll lock while it is open, and every way
 * out (Esc, a press outside, a pick, the palette opening, the slot hiding, unmount) goes through `close`, which releases
 * it exactly once. A pick closes first and scrolls a frame later: `unlockScroll` restarts Lenis, which would stop a smooth
 * scroll begun in the same tick. The tooltip group is the dock's own (a test or page without the shell's still renders it, and
 * the pill's overflow clip stays outside the tooltip). The palette hides the dock by CSS (`html[data-palette=open]`), not by a listener.
 */
export default function Dock({ headings }: DockProps) {
  const [open, setOpen] = useState(false);
  const held = useRef(false);
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLElement>(null);
  const listId = useId();

  const close = useCallback(() => {
    setOpen(false);
    if (!held.current) return;
    held.current = false;
    unlockScroll();
  }, []);

  useEffect(() => {
    const wide = matchMedia(TOC_WIDTH);
    const onWide = () => wide.matches && close();
    wide.addEventListener('change', onWide);
    const offPalette = onPaletteOpen(close);
    return () => {
      wide.removeEventListener('change', onWide);
      offPalette();
      close();
    };
  }, [close]);

  useEffect(() => {
    if (open) list.current?.querySelector('a')?.focus({ preventScroll: true });
  }, [open]);

  const toggle = () => {
    if (open) return close();
    held.current = true;
    lockScroll();
    setOpen(true);
  };

  const top = () => {
    close();
    const lenis = getLenis();
    if (lenis) lenis.scrollTo(0, { immediate: prefersReducedMotion() });
    else window.scrollTo(0, 0);
  };

  const pick = (event: MouseEvent, id: string) => {
    event.preventDefault(); // the provider's anchor handler would scroll a second time
    close();
    trigger.current?.focus({ preventScroll: true });
    requestAnimationFrame(() => scrollToId(id, { immediate: prefersReducedMotion() }));
  };

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !open) return;
    close();
    trigger.current?.focus({ preventScroll: true });
  };

  return (
    <>
      <TooltipGroup>
        <ToolbarDynamic
          data-dock
          open={open}
          onClickOutside={close}
          onKeyDown={onKeyDown}
          className="fixed bottom-4 left-1/2 z-20 -translate-x-1/2 [html[data-palette=open]_&]:hidden"
          panel={
            <nav
              ref={list}
              id={listId}
              aria-label="In this post"
              data-dock-list
              data-lenis-prevent
              className="max-h-[60dvh] overflow-y-auto overscroll-contain border-b border-dock-line p-2"
            >
              {headings.map((h) => (
                <a
                  key={h.id}
                  href={`#${encodeURIComponent(h.id)}`}
                  data-id={h.id}
                  data-depth={h.depth}
                  className={`${ITEM} ${INDENT[h.depth]}`}
                  onClick={(event) => pick(event, h.id)}
                >
                  {h.text}
                </a>
              ))}
            </nav>
          }
        >
          <IconButton icon="dockTop" label="Top" className={BUTTON} onClick={top} />
          <IconButton
            ref={trigger}
            icon="dockList"
            label="In this post"
            className={BUTTON}
            disabled={headings.length === 0}
            aria-expanded={open}
            aria-controls={listId}
            onClick={toggle}
          />
          <ThemeToggle className={BUTTON} />
          <SearchButton className={BUTTON} />
        </ToolbarDynamic>
      </TooltipGroup>
      {/* The page ends 64px under the last link; the dock is 78px tall from the window bottom. This slot takes the 14px between. */}
      <div aria-hidden="true" className="h-5" />
    </>
  );
}
