// The left rail at 768px and up (E01-REQ-06, E01-REQ-08, E01-REQ-40; restyled by issue 177 to sourcetms.md 5). DOM order is
// the reading order and the Tab order: identity, nav, then Theme and Search, so Search is the last control (serial
// position). Sticky at the full viewport height so the controls stay at the bottom while the content scrolls.
import Link from 'next/link';
import { Mark } from './identity';
import { Nav } from './nav';
import type { NavItem } from './nav-items';
import { SearchButton } from './search-button';
import { ThemeToggle } from './theme-toggle';

export default function Rail({ items }: { items: NavItem[] }) {
  return (
    <header
      data-rail
      className="max-md:hidden md:sticky md:top-0 md:flex md:h-dvh md:min-w-0 md:flex-col md:self-start md:pt-[104px] md:pr-8 md:pb-6 md:pl-(--rail-pad)"
    >
      <Link href="/" data-wordmark className="-m-1 flex min-w-0 flex-col items-start self-start rounded-sm p-1">
        <Mark className="-translate-y-0.5" />
        <span data-rail-name className="mt-7 max-w-full truncate text-ident font-medium text-gray-12">
          Dhanush Anegondi
        </span>
        <span data-rail-line className="max-w-full truncate text-ident text-text-secondary">
          Data engineering write-ups
        </span>
      </Link>
      <div className="mt-7">
        <Nav items={items} />
      </div>
      {/* 16px glyphs in 44px targets (the reference draws 14px icons in 28px boxes); -ml lines the glyph up with the text. */}
      <div className="mt-auto -ml-3.5 flex items-center">
        <ThemeToggle className="[&_svg]:size-4" />
        <SearchButton className="[&_svg]:size-4" />
      </div>
    </header>
  );
}
