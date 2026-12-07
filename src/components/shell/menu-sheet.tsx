// The menu sheet under 1024px (E01-REQ-29, E01-REQ-40): the one-line description, the same nav as the rail, the theme
// control and Search last, in a gray-1 panel with a hairline, 44px items. It is mounted once and only changes state: closed it is `inert` and
// invisible, so no extra node comes and goes (lessons 2026-11-29). Structure after a slide-down mobile menu (21st.dev
// anelkabag/navbar2, no code taken). The panel is fixed from the bar's bottom edge, so a page scrolled a little still
// shows the whole sheet; the strip under the panel is a scrim that closes it. The panel is its own scroll box
// (`data-lenis-prevent`) while the page behind is locked and inert (top-bar.tsx owns that).
import type { MouseEvent } from 'react';
import { Nav } from './nav';
import { DESCRIPTION, type NavItem } from './nav-items';
import { SearchButton } from './search-button';
import { ThemeToggle } from './theme-toggle';

export const MENU_SHEET_ID = 'menu-sheet';

type Props = {
  open: boolean;
  /** Viewport y where the sheet starts (the bar's bottom edge when it opened). */
  top: number;
  items: NavItem[];
  onClose: () => void;
};

export function MenuSheet({ open, top, items, onClose }: Props) {
  // A link inside the sheet closes it, also when it points at the page the reader is already on.
  const onPanelClick = (event: MouseEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('a')) onClose();
  };
  return (
    <div
      id={MENU_SHEET_ID}
      data-menu-sheet
      data-open={open}
      inert={!open}
      style={{ top }}
      className="invisible fixed inset-x-0 bottom-0 z-40 flex flex-col opacity-0 transition-[opacity,visibility] duration-(--dur-plate) ease-(--ease) data-[open=true]:visible data-[open=true]:opacity-100"
    >
      <div
        data-lenis-prevent
        data-menu-panel
        onClick={onPanelClick}
        className="-translate-y-2 overflow-y-auto overscroll-contain border-b border-hairline bg-gray-1 px-5 pt-2 pb-4 transition-[translate] duration-(--dur-plate) ease-(--ease) md:px-10 in-data-[open=true]:translate-y-0"
      >
        <p data-menu-description className="mt-2 mb-4 text-ui text-text-secondary">
          {DESCRIPTION}
        </p>
        <Nav items={items} />
        <div className="mt-2 flex items-center justify-between border-t border-hairline pt-2">
          <ThemeToggle />
          <SearchButton />
        </div>
      </div>
      <div aria-hidden="true" data-menu-scrim onClick={onClose} className="min-h-0 flex-1 bg-gray-1/80" />
    </div>
  );
}
