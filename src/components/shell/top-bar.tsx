'use client';

// The top bar under 768px (E01-REQ-07, E01-REQ-29, E01-REQ-39): 56px, the 32px mark left (issue 177), Menu then Search right
// (Search last, E01-REQ-40). It scrolls away with the page. Menu opens the sheet (menu-sheet.tsx); while it is open the
// page behind is locked (lockScroll, AD-19) and inert, Tab stays in the bar and the sheet, Esc or a second Menu press
// closes it and focus goes back to Menu. At most one overlay: opening the palette closes the sheet.
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import { onPaletteOpen } from '../../lib/palette-bus';
import { lockScroll, unlockScroll } from '../../motion/scroll';
import { IconButton } from '../ui/icons';
import { MENU_SHEET_ID, MenuSheet } from './menu-sheet';
import { sheetOn, wrapTab, type SheetState } from './menu-sheet-logic';
import type { NavItem } from './nav-items';
import { Mark } from './identity';
import { SearchButton } from './search-button';

const FOCUSABLE = 'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])';

export default function TopBar({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  // The sheet belongs to the route it was opened on: any route change closes it and clears that route, so Back or
  // Forward never reopens it. Reset during render, so no frame shows it open on the wrong route.
  const [sheet, setSheet] = useState<SheetState>({ path: pathname, open: false });
  const [top, setTop] = useState(56);
  const current = sheetOn(sheet, pathname);
  if (current !== sheet) setSheet(current);
  const open = current.open;
  const header = useRef<HTMLElement>(null);
  const menu = useRef<HTMLButtonElement>(null);

  const close = useCallback((returnFocus = true) => {
    setSheet((s) => ({ ...s, open: false }));
    if (returnFocus) menu.current?.focus();
  }, []);

  useEffect(() => {
    if (!open) return;
    const bar = header.current;
    const page = document.querySelector('[data-page]');
    lockScroll();
    page?.setAttribute('inert', '');
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        close();
      } else if (event.key === 'Tab' && bar) {
        const loop = [...bar.querySelectorAll<HTMLElement>(FOCUSABLE)];
        const to = wrapTab(loop.indexOf(document.activeElement as HTMLElement), loop.length, event.shiftKey);
        if (to !== null) {
          event.preventDefault();
          loop[to].focus();
        }
      }
    };
    document.addEventListener('keydown', onKey);
    const offPalette = onPaletteOpen(() => close(false));
    const wide = matchMedia('(min-width: 768px)');
    const onWide = () => wide.matches && close(false);
    wide.addEventListener('change', onWide);
    // Back and Forward close it too, also when the history entry shares the pathname (a hash, a query).
    const onPop = () => close(false);
    window.addEventListener('popstate', onPop);
    return () => {
      document.removeEventListener('keydown', onKey);
      offPalette();
      wide.removeEventListener('change', onWide);
      window.removeEventListener('popstate', onPop);
      page?.removeAttribute('inert');
      unlockScroll();
    };
  }, [open, close]);

  const toggle = () => {
    if (open) return close();
    setTop(Math.max(0, Math.round(header.current?.getBoundingClientRect().bottom ?? 56)));
    setSheet({ path: pathname, open: true });
  };

  return (
    <header ref={header} data-top-bar className="flex h-14 items-center justify-between px-5 md:hidden">
      <Link href="/" data-wordmark aria-label="Dhanush Anegondi, home" className="-ml-1.5 inline-flex size-11 items-center justify-center rounded-sm">
        <Mark className="translate-y-1.5" />
      </Link>
      <div className="flex items-center gap-1">
        <IconButton
          ref={menu}
          icon="menu"
          label="Menu"
          state={open ? 'open' : 'closed'}
          aria-expanded={open}
          aria-controls={MENU_SHEET_ID}
          data-press
          data-menu-button
          className="w-auto gap-2 px-2.5 text-ui"
          onClick={toggle}
        >
          Menu
        </IconButton>
        <SearchButton />
      </div>
      <MenuSheet open={open} top={top} items={items} onClose={close} />
    </header>
  );
}
