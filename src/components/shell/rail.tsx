// The left rail at 1024px and up (E01-REQ-06, E01-REQ-08, E01-REQ-40). DOM order is the reading order and the Tab
// order: wordmark, description, nav, then Theme and Search, so Search is the last control (serial position). Sticky at
// the full viewport height so the controls stay at the bottom while the content scrolls.
import Link from 'next/link';
import { ThemeToggle } from './theme-toggle';
import { Nav } from './nav';
import type { NavItem } from './nav-items';
import { SearchButton } from './search-button';

export default function Rail({ items }: { items: NavItem[] }) {
  return (
    <header data-rail className="max-lg:hidden lg:sticky lg:top-0 lg:flex lg:h-dvh lg:min-w-0 lg:flex-col lg:self-start lg:py-12">
      <Link href="/" data-wordmark className="inline-flex min-h-11 items-center self-start rounded-sm font-display text-wordmark text-gray-12">
        dhanush
      </Link>
      <p data-rail-description className="mt-4 mb-7 text-ui text-text-secondary">
        Write-ups of things I built and measured, and notes on papers I rebuilt.
      </p>
      <Nav items={items} />
      <div className="mt-auto flex items-center gap-1">
        <ThemeToggle />
        <SearchButton />
      </div>
    </header>
  );
}
